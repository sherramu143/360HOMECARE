import crypto from 'node:crypto';

export type AuthRole = 'customer' | 'partner' | 'admin';

export interface AuthUser {
  sub: string;
  phone: string;
  role: AuthRole;
  iat: number;
  exp: number;
}

export type GovIdType = 'aadhaar' | 'pan' | 'driving_license' | 'voter_id';

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

const DEV_JWT_FALLBACK = 'nearby360-dev-jwt-secret-change-in-production-32bytes';
const DEV_PAYMENT_FALLBACK = 'nearby360-dev-payment-secret-change-in-production';
const DEV_PAYOUT_ENC_FALLBACK = 'nearby360-dev-payout-aes256-key-change-in-prod-32b';

function getPayoutEncryptionKey(): Buffer {
  const raw = process.env.PAYOUT_ENCRYPTION_KEY;
  if (process.env.NODE_ENV === 'production' && (!raw || raw.length < 32)) {
    throw new Error('PAYOUT_ENCRYPTION_KEY must be set (>= 32 chars) in production');
  }
  return crypto
    .createHash('sha256')
    .update(raw || DEV_PAYOUT_ENC_FALLBACK)
    .digest();
}

export function encryptSensitiveValue(plaintext: string): string {
  const key = getPayoutEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSensitiveValue(payload: string): string {
  const parts = payload.split(':');
  if (parts.length !== 3) {
    throw new Error('Corrupted encrypted payload');
  }
  const [ivHex, tagHex, dataHex] = parts;
  const key = getPayoutEncryptionKey();
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(ivHex, 'hex')
  );
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function maskBankAccount(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length <= 4) return digits;
  return `XXXX${digits.slice(-4)}`;
}

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (process.env.NODE_ENV === 'production' && (!secret || secret.length < 32)) {
    throw new Error('JWT_SECRET must be set (>= 32 chars) in production');
  }
  return secret || DEV_JWT_FALLBACK;
}

export function getPaymentSecret(): string {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET;
  if (process.env.NODE_ENV === 'production' && (!secret || secret.length < 24)) {
    throw new Error('PAYMENT_WEBHOOK_SECRET must be set in production');
  }
  return secret || DEV_PAYMENT_FALLBACK;
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): Buffer {
  const pad = input.length % 4 === 0 ? '' : '='.repeat(4 - (input.length % 4));
  const b64 = input.replace(/-/g, '+').replace(/_/g, '/') + pad;
  return Buffer.from(b64, 'base64');
}

export function generateOtpCode(): string {
  // Temporary fixed OTP for testing across dev & production until SMS gateway is wired
  return '123456';
}

export function createSalt(): string {
  return crypto.randomBytes(16).toString('hex');
}

export function hashOtp(phone: string, otp: string, salt: string): string {
  return crypto
    .createHmac('sha256', salt)
    .update(`${phone.trim()}:${otp.trim()}`)
    .digest('hex');
}

export function verifyOtpHash(
  phone: string,
  otp: string,
  salt: string,
  expectedHash: string
): boolean {
  const computed = hashOtp(phone, otp, salt);
  const a = Buffer.from(computed, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function signJwt(
  payload: Omit<AuthUser, 'iat' | 'exp'>,
  expiresInSeconds = 60 * 60 * 24 * 7
): string {
  const now = Math.floor(Date.now() / 1000);
  const fullPayload: AuthUser = {
    ...payload,
    iat: now,
    exp: now + expiresInSeconds,
  };
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64UrlEncode(JSON.stringify(fullPayload));
  const signature = base64UrlEncode(
    crypto
      .createHmac('sha256', getJwtSecret())
      .update(`${header}.${body}`)
      .digest()
  );
  return `${header}.${body}.${signature}`;
}

export function verifyJwt(token: string): AuthUser | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expectedSig = base64UrlEncode(
      crypto
        .createHmac('sha256', getJwtSecret())
        .update(`${header}.${body}`)
        .digest()
    );
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }
    const decoded = JSON.parse(base64UrlDecode(body).toString('utf8')) as AuthUser;
    if (!decoded.exp || decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function signPaymentPayload(orderId: string, paymentId: string): string {
  return crypto
    .createHmac('sha256', getPaymentSecret())
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
}

export function verifyPaymentSignature(
  orderId: string,
  paymentId: string,
  signature: string
): boolean {
  try {
    const expected = signPaymentPayload(orderId, paymentId);
    const a = Buffer.from(signature, 'hex');
    const b = Buffer.from(expected, 'hex');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function verifyCashfreeWebhookSignature(
  timestamp: string,
  rawBody: string,
  signature: string,
  secret: string
): boolean {
  try {
    if (!timestamp || !signature || !secret) return false;
    const expected = crypto
      .createHmac('sha256', secret)
      .update(`${timestamp}${rawBody}`)
      .digest('base64');
    const a = Buffer.from(signature.trim(), 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function validateGovIdFormat(type: GovIdType, raw: string): boolean {
  const trimmed = raw.trim();
  const compact = trimmed.replace(/[\s-]+/g, '');
  switch (type) {
    case 'aadhaar':
      return /^\d{12}$/.test(compact);
    case 'pan':
      return /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(trimmed.toUpperCase());
    case 'driving_license':
      return /^[A-Z0-9]{10,20}$/.test(compact.toUpperCase());
    case 'voter_id':
      return /^[A-Z0-9]{8,16}$/.test(compact.toUpperCase());
    default:
      return false;
  }
}

export function maskGovId(type: GovIdType, raw: string): string {
  const compact = raw.trim().replace(/[\s-]+/g, '').toUpperCase();
  if (type === 'aadhaar') {
    return `XXXX-XXXX-${compact.slice(-4)}`;
  }
  if (type === 'pan') {
    return `XXXXX${compact.slice(-5)}`;
  }
  return `XXXX-${compact.slice(-4)}`;
}

export function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.startsWith('91') && digits.length === 12) return `+${digits}`;
  return `+${digits}`;
}

export function last10Digits(phone: string): string {
  return phone.replace(/\D/g, '').slice(-10);
}

import {
  BadRequestError,
  ForbiddenError,
  TooManyRequestsError,
  UnauthorizedError,
} from '../../utils/errors.js';
import {
  type AuthRole,
  createSalt,
  generateOtpCode,
  hashOtp,
  normalizePhone,
  signJwt,
  verifyOtpHash,
} from '../../utils/security.js';
import type { AuditService } from '../audit/audit.service.js';
import type { StateService } from '../state/state.service.js';
import type { AuthRepository } from './auth.repository.js';

export class AuthService {
  constructor(
    private readonly repo: AuthRepository,
    private readonly audit: AuditService,
    private readonly state: StateService
  ) {}

  private async assertAdminAllowed(phone: string, role: AuthRole): Promise<void> {
    if (role !== 'admin') return;
    const allowListRaw = process.env.ADMIN_PHONES?.trim();
    if (process.env.NODE_ENV === 'production' || allowListRaw) {
      const allowList = (allowListRaw ?? '')
        .split(',')
        .map((p) => normalizePhone(p))
        .filter(Boolean);
      if (!allowList.includes(phone)) {
        await this.audit.log(phone, role, 'ADMIN_LOGIN_DENIED');
        throw new ForbiddenError('Phone not authorized for admin portal.');
      }
    }
  }

  async requestOtp(input: { phone: string; role: AuthRole }): Promise<Record<string, unknown>> {
    const phone = normalizePhone(input.phone);
    const otp = generateOtpCode();
    const salt = createSalt();
    const hash = hashOtp(phone, otp, salt);
    const expiresAt = Date.now() + 5 * 60 * 1000;

    await this.repo.storeOtp(phone, hash, salt, expiresAt);
    await this.audit.log(phone, input.role, 'OTP_REQUESTED');

    const response: Record<string, unknown> = {
      sent: true,
      phone,
      expiresInSeconds: 300,
    };
    if (process.env.NODE_ENV !== 'production') {
      response.devOtp = otp;
    }
    return response;
  }

  async verifyOtp(input: {
    phone: string;
    otp: string;
    role: AuthRole;
  }): Promise<{ token: string; user: { id: string; phone: string; role: AuthRole }; state: Record<string, unknown> }> {
    const phone = normalizePhone(input.phone);
    const record = await this.repo.getOtpRecord(phone);

    if (!record) {
      throw new BadRequestError('No active OTP found. Please request a new code.');
    }

    if (Date.now() > record.expiresAt) {
      await this.assertAdminAllowed(phone, input.role);
      await this.repo.clearOtp(phone);
      throw new BadRequestError('OTP expired. Please request a new code.');
    }

    if (record.attempts >= 5) {
      await this.assertAdminAllowed(phone, input.role);
      await this.repo.clearOtp(phone);
      throw new TooManyRequestsError('Too many failed OTP attempts. Request a new code.');
    }

    const valid = verifyOtpHash(phone, input.otp, record.salt, record.otpHash);
    if (!valid) {
      await this.repo.incrementOtpAttempts(phone);
      await this.audit.log(phone, input.role, 'OTP_VERIFY_FAILED');
      throw new UnauthorizedError('Invalid OTP code.');
    }

    await this.assertAdminAllowed(phone, input.role);

    await this.repo.clearOtp(phone);
    const user = await this.repo.upsertUser(phone, input.role);
    const token = signJwt({ sub: user.id, phone: user.phone, role: user.role });
    await this.audit.log(user.phone, user.role, 'LOGIN_SUCCESS', user.id);

    const now = Math.floor(Date.now() / 1000);
    const appState = await this.state.getState({
      sub: user.id,
      phone: user.phone,
      role: user.role,
      iat: now,
      exp: now + 60 * 60 * 24 * 7,
    });
    return { token, user, state: appState };
  }
}

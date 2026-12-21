import type { DbClient } from '../../config/database.js';
import type { AuthRole } from '../../utils/security.js';

export interface OtpRecord {
  phone: string;
  otpHash: string;
  salt: string;
  attempts: number;
  expiresAt: number;
}

export interface UserRecord {
  id: string;
  phone: string;
  role: AuthRole;
}

export class AuthRepository {
  constructor(private readonly db: DbClient) {}

  async storeOtp(
    phone: string,
    otpHash: string,
    salt: string,
    expiresAt: number
  ): Promise<void> {
    await this.db.query(
      `INSERT INTO otp_codes (phone, otp_hash, salt, attempts, expires_at)
       VALUES ($1, $2, $3, 0, $4)
       ON CONFLICT (phone) DO UPDATE
       SET otp_hash = EXCLUDED.otp_hash,
           salt = EXCLUDED.salt,
           attempts = 0,
           expires_at = EXCLUDED.expires_at`,
      [phone, otpHash, salt, expiresAt]
    );
  }

  async getOtpRecord(phone: string): Promise<OtpRecord | null> {
    const { rows } = await this.db.query(
      'SELECT phone, otp_hash, salt, attempts, expires_at FROM otp_codes WHERE phone = $1',
      [phone]
    );
    const r = rows[0];
    if (!r) return null;
    return {
      phone: String(r.phone),
      otpHash: String(r.otp_hash),
      salt: String(r.salt),
      attempts: Number(r.attempts),
      expiresAt: Number(r.expires_at),
    };
  }

  async incrementOtpAttempts(phone: string): Promise<number> {
    const { rows } = await this.db.query<{ attempts: number }>(
      `UPDATE otp_codes SET attempts = attempts + 1 WHERE phone = $1 RETURNING attempts`,
      [phone]
    );
    return Number(rows[0]?.attempts ?? 0);
  }

  async clearOtp(phone: string): Promise<void> {
    await this.db.query('DELETE FROM otp_codes WHERE phone = $1', [phone]);
  }

  async upsertUser(phone: string, role: AuthRole): Promise<UserRecord> {
    const { rows } = await this.db.query<{ id: string; phone: string; role: AuthRole }>(
      'SELECT id, phone, role FROM users WHERE phone = $1',
      [phone]
    );
    const existing = rows[0];
    if (existing) {
      await this.db.query('UPDATE users SET role = $1 WHERE id = $2', [role, existing.id]);
      return { id: existing.id, phone: existing.phone, role };
    }
    const id = `usr-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    await this.db.query(
      'INSERT INTO users (id, phone, role) VALUES ($1, $2, $3)',
      [id, phone, role]
    );
    return { id, phone, role };
  }
}

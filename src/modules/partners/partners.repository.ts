import type { DbClient } from '../../config/database.js';
import {
  decryptSensitiveValue,
  encryptSensitiveValue,
  type GovIdType,
  last10Digits,
  maskBankAccount,
  maskGovId,
} from '../../utils/security.js';

export interface PayoutAccountMasked {
  accountHolderName: string;
  bankName: string;
  accountNumberMasked: string;
  ifscCode: string;
  upiId?: string;
  payoutVerified: boolean;
  updatedAt: number;
}

export interface PayoutRecord {
  id: string;
  partnerId: string;
  transferMode: 'bank_imps' | 'upi';
  amount: number;
  accountMasked: string;
  ifscCode?: string;
  upiId?: string;
  gatewayProvider: string;
  gatewayTransferId?: string;
  gatewayUtr?: string;
  status: 'pending' | 'processing' | 'success' | 'failed' | 'reversed';
  failureReason?: string;
  createdAt: number;
}

export class PartnersRepository {
  constructor(private readonly db: DbClient) {}

  async existsByPhone(phone: string): Promise<boolean> {
    const digits = last10Digits(phone);
    const { rows } = await this.db.query<{ phone: string }>('SELECT phone FROM technicians');
    return rows.some((r) => last10Digits(r.phone) === digits);
  }

  async findProfileByPhone(phone: string): Promise<Record<string, unknown> | null> {
    const digits = last10Digits(phone);
    const { rows } = await this.db.query('SELECT * FROM technicians ORDER BY created_at DESC');
    const match = rows.find((r) => last10Digits(String(r.phone ?? '')) === digits);
    if (!match) return null;

    const payoutAccount = await this.getMaskedPayoutAccount(String(match.id));

    return {
      id: String(match.id),
      name: String(match.name),
      phone: String(match.phone),
      specialty: JSON.parse(String(match.specialty_json)) as string[],
      area: String(match.area),
      distanceKm: Number(match.distance_km),
      rating: Number(match.rating),
      jobsCompleted: Number(match.jobs_completed),
      experienceYears: Number(match.experience_years),
      verified: Boolean(match.verified),
      kycStatus: String(match.kyc_status || 'approved'),
      responseMins: Number(match.response_mins),
      baseQuoteMultiplier: Number(match.base_quote_multiplier),
      warrantyDays: Number(match.warranty_days),
      languages: JSON.parse(String(match.languages_json)) as string[],
      badge: String(match.badge),
      photoUri: (match.photo_uri as string) || undefined,
      payoutAccount,
    };
  }

  async updatePhoto(phone: string, photoUri: string): Promise<Record<string, unknown> | null> {
    const digits = last10Digits(phone);
    const { rows } = await this.db.query<{ id: string; phone: string }>(
      'SELECT id, phone FROM technicians ORDER BY created_at DESC'
    );
    const match = rows.find((r) => last10Digits(r.phone) === digits);
    if (!match) return null;

    await this.db.query('UPDATE technicians SET photo_uri = $1 WHERE id = $2', [
      photoUri.trim(),
      match.id,
    ]);
    return this.findProfileByPhone(phone);
  }

  async register(input: {
    name: string;
    phone: string;
    area: string;
    specialty: string[];
    experienceYears: number;
    govIdType: GovIdType;
    idProofNumber: string;
    govIdDocUri: string;
    govIdDocName: string;
    warrantyDays: number;
    languages: string[];
    payoutAccount?: {
      accountHolderName: string;
      bankName: string;
      accountNumber: string;
      ifscCode: string;
      upiId?: string;
    };
  }): Promise<Record<string, unknown>> {
    const id = `tech-${Date.now()}`;
    const badge = `KYC Pending · ${input.area.split(',')[0]}`;
    const maskedId = maskGovId(input.govIdType, input.idProofNumber);
    const docUri = input.govIdDocUri.trim();
    const docName = input.govIdDocName.trim();

    let savedPayoutAccount: PayoutAccountMasked | null = null;

    await this.db.withTransaction(async (tx) => {
      await tx.query(
        `INSERT INTO technicians (
          id, name, phone, specialty_json, area, distance_km, rating, jobs_completed,
          experience_years, verified, response_mins, base_quote_multiplier, warranty_days,
          languages_json, badge, id_proof_number, gov_id_type, gov_id_doc_uri, gov_id_doc_name, kyc_status
        ) VALUES ($1,$2,$3,$4,$5,1.0,5.0,0,$6,FALSE,25,1.0,$7,$8,$9,$10,$11,$12,$13,'pending')`,
        [
          id,
          input.name.trim(),
          input.phone.trim(),
          JSON.stringify(input.specialty),
          input.area.trim(),
          input.experienceYears,
          input.warrantyDays,
          JSON.stringify(input.languages),
          badge,
          maskedId,
          input.govIdType,
          docUri,
          docName,
        ]
      );

      if (input.payoutAccount) {
        savedPayoutAccount = await this.upsertPayoutAccountWithClient(
          tx,
          id,
          input.payoutAccount
        );
      }
    });

    return {
      id,
      name: input.name.trim(),
      phone: input.phone.trim(),
      specialty: input.specialty,
      area: input.area.trim(),
      distanceKm: 1.0,
      rating: 5.0,
      jobsCompleted: 0,
      experienceYears: input.experienceYears,
      verified: false,
      kycStatus: 'pending',
      govIdType: input.govIdType,
      idProofMasked: maskedId,
      govIdDocUri: docUri,
      govIdDocName: docName,
      responseMins: 25,
      baseQuoteMultiplier: 1.0,
      warrantyDays: input.warrantyDays,
      languages: input.languages,
      badge,
      payoutAccount: savedPayoutAccount,
    };
  }

  private async upsertPayoutAccountWithClient(
    client: DbClient,
    partnerId: string,
    input: {
      accountHolderName: string;
      bankName: string;
      accountNumber: string;
      ifscCode: string;
      upiId?: string;
    }
  ): Promise<PayoutAccountMasked> {
    const encrypted = encryptSensitiveValue(input.accountNumber);
    const masked = maskBankAccount(input.accountNumber);

    const { rows } = await client.query<{ updated_at_ms: string }>(
      `INSERT INTO partner_payout_accounts (
        partner_id, account_holder_name, bank_name, account_number_encrypted,
        account_number_masked, ifsc_code, upi_id, payout_verified, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,FALSE,NOW())
      ON CONFLICT (partner_id) DO UPDATE SET
        account_holder_name = EXCLUDED.account_holder_name,
        bank_name = EXCLUDED.bank_name,
        account_number_encrypted = EXCLUDED.account_number_encrypted,
        account_number_masked = EXCLUDED.account_number_masked,
        ifsc_code = EXCLUDED.ifsc_code,
        upi_id = EXCLUDED.upi_id,
        cashfree_bene_id = NULL,
        payout_verified = FALSE,
        updated_at = NOW()
      RETURNING (EXTRACT(EPOCH FROM updated_at) * 1000)::bigint AS updated_at_ms`,
      [
        partnerId,
        input.accountHolderName.trim(),
        input.bankName.trim(),
        encrypted,
        masked,
        input.ifscCode.trim().toUpperCase(),
        input.upiId?.trim() || null,
      ]
    );

    return {
      accountHolderName: input.accountHolderName.trim(),
      bankName: input.bankName.trim(),
      accountNumberMasked: masked,
      ifscCode: input.ifscCode.trim().toUpperCase(),
      upiId: input.upiId?.trim() || undefined,
      payoutVerified: false,
      updatedAt: Number(rows[0]?.updated_at_ms ?? Date.now()),
    };
  }

  async upsertPayoutAccount(
    partnerId: string,
    input: {
      accountHolderName: string;
      bankName: string;
      accountNumber: string;
      ifscCode: string;
      upiId?: string;
    }
  ): Promise<PayoutAccountMasked> {
    return this.upsertPayoutAccountWithClient(this.db, partnerId, input);
  }

  async getMaskedPayoutAccount(partnerId: string): Promise<PayoutAccountMasked | null> {
    const { rows } = await this.db.query(
      `SELECT account_holder_name, bank_name, account_number_masked, ifsc_code, upi_id,
              payout_verified, (EXTRACT(EPOCH FROM updated_at) * 1000)::bigint AS updated_at_ms
       FROM partner_payout_accounts
       WHERE partner_id = $1`,
      [partnerId]
    );
    const r = rows[0];
    if (!r) return null;
    return {
      accountHolderName: String(r.account_holder_name),
      bankName: String(r.bank_name),
      accountNumberMasked: String(r.account_number_masked),
      ifscCode: String(r.ifsc_code),
      upiId: (r.upi_id as string | null) ?? undefined,
      payoutVerified: Boolean(r.payout_verified),
      updatedAt: Number(r.updated_at_ms ?? Date.now()),
    };
  }

  async listAllForAdmin(): Promise<Record<string, unknown>[]> {
    const { rows } = await this.db.query('SELECT * FROM technicians ORDER BY created_at DESC');
    return rows.map((t) => ({
      id: String(t.id),
      name: String(t.name),
      phone: String(t.phone),
      specialty: JSON.parse(String(t.specialty_json)) as string[],
      area: String(t.area),
      experienceYears: Number(t.experience_years),
      verified: Boolean(t.verified),
      kycStatus: String(t.kyc_status || 'approved'),
      govIdType: (t.gov_id_type as GovIdType) || 'aadhaar',
      idProofMasked: String(t.id_proof_number || 'XXXX'),
      govIdDocUri: (t.gov_id_doc_uri as string | null) ?? null,
      govIdDocName: (t.gov_id_doc_name as string | null) ?? null,
      warrantyDays: Number(t.warranty_days),
    }));
  }

  async updateKyc(
    id: string,
    status: 'approved' | 'rejected'
  ): Promise<{ id: string; name: string; kycStatus: string; verified: boolean } | null> {
    const { rows } = await this.db.query('SELECT * FROM technicians WHERE id = $1', [id]);
    const row = rows[0];
    if (!row) return null;

    const verified = status === 'approved';
    const badge = verified
      ? `Verified · ${String(row.area).split(',')[0]}`
      : 'KYC Rejected';

    await this.db.query(
      'UPDATE technicians SET kyc_status = $1, verified = $2, badge = $3 WHERE id = $4',
      [status, verified, badge, id]
    );

    return {
      id,
      name: String(row.name),
      kycStatus: status,
      verified,
    };
  }

  private mapPayoutRow(r: Record<string, unknown>): PayoutRecord {
    return {
      id: String(r.id),
      partnerId: String(r.partner_id),
      transferMode: (r.transfer_mode as 'bank_imps' | 'upi') || 'bank_imps',
      amount: Number(r.amount),
      accountMasked: String(r.account_masked),
      ifscCode: (r.ifsc_code as string | null) ?? undefined,
      upiId: (r.upi_id as string | null) ?? undefined,
      gatewayProvider: String(r.gateway_provider ?? 'cashfree'),
      gatewayTransferId: (r.gateway_transfer_id as string | null) ?? undefined,
      gatewayUtr: (r.gateway_utr as string | null) ?? undefined,
      status: String(r.status) as PayoutRecord['status'],
      failureReason: (r.failure_reason as string | null) ?? undefined,
      createdAt: Number(r.created_at_ms ?? Date.now()),
    };
  }

  async getEarnings(partnerId?: string | null): Promise<Record<string, unknown>> {
    if (!partnerId) {
      return {
        todayEarnings: 0,
        thisWeekEarnings: 0,
        availableBalance: 0,
        totalEarned: 0,
        totalPaidOut: 0,
        weeklyChart: [0, 0, 0, 0, 0, 0, 0],
        ledger: [],
        payouts: [],
        payoutAccount: null,
      };
    }

    const [ledgerRes, payoutsRes, payoutAccount] = await Promise.all([
      this.db.query(
        `SELECT id, partner_id, booking_or_order_id, entry_type, amount, note,
                (EXTRACT(EPOCH FROM created_at) * 1000)::bigint AS created_at_ms
         FROM partner_ledger
         WHERE partner_id = $1
         ORDER BY created_at DESC`,
        [partnerId]
      ),
      this.db.query(
        `SELECT *, (EXTRACT(EPOCH FROM created_at) * 1000)::bigint AS created_at_ms
         FROM partner_payouts
         WHERE partner_id = $1
         ORDER BY created_at DESC`,
        [partnerId]
      ),
      this.getMaskedPayoutAccount(partnerId),
    ]);

    const entries = ledgerRes.rows.map((r) => ({
      id: String(r.id),
      refId: String(r.booking_or_order_id),
      entryType: String(r.entry_type),
      amount: Number(r.amount),
      note: String(r.note ?? ''),
      createdAt: Number(r.created_at_ms),
    }));

    const totalEarned = entries
      .filter((e) => e.entryType === 'earning')
      .reduce((sum, e) => sum + e.amount, 0);
    const totalAdjustments = entries
      .filter((e) => e.entryType === 'adjustment')
      .reduce((sum, e) => sum + e.amount, 0);
    const totalPaidOut = entries
      .filter((e) => e.entryType === 'payout')
      .reduce((sum, e) => sum + Math.abs(e.amount), 0);

    const now = new Date();
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    ).getTime();
    const startOf7Days = startOfToday - 6 * 24 * 60 * 60 * 1000;

    const weeklyChart = [0, 0, 0, 0, 0, 0, 0];
    let todayEarnings = 0;
    let thisWeekEarnings = 0;

    for (const e of entries) {
      if (e.entryType !== 'earning') continue;
      if (e.createdAt >= startOfToday) {
        todayEarnings += e.amount;
      }
      if (e.createdAt >= startOf7Days) {
        thisWeekEarnings += e.amount;
        const dayIndex = Math.min(
          6,
          Math.max(0, Math.floor((e.createdAt - startOf7Days) / (24 * 60 * 60 * 1000)))
        );
        weeklyChart[dayIndex] += e.amount;
      }
    }

    return {
      todayEarnings,
      thisWeekEarnings,
      availableBalance: Math.max(0, totalEarned + totalAdjustments - totalPaidOut),
      totalEarned,
      totalPaidOut,
      weeklyChart,
      ledger: entries,
      payouts: payoutsRes.rows.map((r) => this.mapPayoutRow(r)),
      payoutAccount,
    };
  }

  async listPayouts(partnerId: string): Promise<PayoutRecord[]> {
    const { rows } = await this.db.query(
      `SELECT *, (EXTRACT(EPOCH FROM created_at) * 1000)::bigint AS created_at_ms
       FROM partner_payouts
       WHERE partner_id = $1
       ORDER BY created_at DESC`,
      [partnerId]
    );
    return rows.map((r) => this.mapPayoutRow(r));
  }

  async findPayoutByIdempotencyKey(
    partnerId: string,
    idempotencyKey: string
  ): Promise<PayoutRecord | null> {
    const { rows } = await this.db.query(
      `SELECT *, (EXTRACT(EPOCH FROM created_at) * 1000)::bigint AS created_at_ms
       FROM partner_payouts
       WHERE partner_id = $1 AND idempotency_key = $2`,
      [partnerId, idempotencyKey]
    );
    return rows[0] ? this.mapPayoutRow(rows[0]) : null;
  }

  async reserveAtomicPayout(input: {
    partnerId: string;
    payoutId: string;
    idempotencyKey: string;
    amount: number;
    transferMode: 'bank_imps' | 'upi';
  }): Promise<
    | {
        kind: 'existing';
        payout: PayoutRecord;
      }
    | {
        kind: 'reserved';
        payout: PayoutRecord;
        decryptedAccount: {
          accountHolderName: string;
          accountNumber: string;
          ifscCode: string;
          upiId?: string;
          existingBeneId: string | null;
        };
      }
  > {
    return this.db.withTransaction(async (tx) => {
      const existingRes = await tx.query(
        `SELECT *, (EXTRACT(EPOCH FROM created_at) * 1000)::bigint AS created_at_ms
         FROM partner_payouts
         WHERE partner_id = $1 AND idempotency_key = $2`,
        [input.partnerId, input.idempotencyKey]
      );
      if (existingRes.rows[0]) {
        return {
          kind: 'existing' as const,
          payout: this.mapPayoutRow(existingRes.rows[0]),
        };
      }

      // Lock technician row to serialize concurrent withdrawal attempts
      const techRes = await tx.query<{ kyc_status: string }>(
        'SELECT kyc_status FROM technicians WHERE id = $1 FOR UPDATE',
        [input.partnerId]
      );
      const tech = techRes.rows[0];
      if (!tech) {
        throw new Error('PARTNER_NOT_FOUND');
      }
      if (String(tech.kyc_status) !== 'approved') {
        throw new Error('KYC_NOT_APPROVED');
      }

      const accRes = await tx.query(
        'SELECT * FROM partner_payout_accounts WHERE partner_id = $1',
        [input.partnerId]
      );
      const acc = accRes.rows[0];
      if (!acc) {
        throw new Error('PAYOUT_ACCOUNT_MISSING');
      }
      if (input.transferMode === 'upi' && !acc.upi_id) {
        throw new Error('UPI_ID_MISSING');
      }

      const ledgerRes = await tx.query<{ entry_type: string; amount: number }>(
        'SELECT entry_type, amount FROM partner_ledger WHERE partner_id = $1',
        [input.partnerId]
      );

      let available = 0;
      for (const r of ledgerRes.rows) {
        if (r.entry_type === 'earning' || r.entry_type === 'adjustment') {
          available += Number(r.amount);
        } else if (r.entry_type === 'payout') {
          available -= Math.abs(Number(r.amount));
        }
      }

      if (input.amount > available) {
        throw new Error(`INSUFFICIENT_BALANCE:${Math.max(0, available)}`);
      }

      const decryptedNumber = decryptSensitiveValue(String(acc.account_number_encrypted));
      const masked = String(acc.account_number_masked);
      const ifsc = String(acc.ifsc_code);
      const upiId = (acc.upi_id as string | null) ?? undefined;

      await tx.query(
        `INSERT INTO partner_ledger (id, partner_id, booking_or_order_id, entry_type, amount, note)
         VALUES ($1,$2,$3,'payout',$4,$5)`,
        [
          `led-pay-${input.payoutId}`,
          input.partnerId,
          input.payoutId,
          -Math.abs(input.amount),
          `Payout (${input.transferMode === 'upi' ? upiId : `${String(acc.bank_name)} ${masked}`})`,
        ]
      );

      const { rows: payoutRows } = await tx.query(
        `INSERT INTO partner_payouts (
          id, partner_id, idempotency_key, transfer_mode, amount, account_masked,
          ifsc_code, upi_id, gateway_provider, status
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'cashfree','processing')
        RETURNING *, (EXTRACT(EPOCH FROM created_at) * 1000)::bigint AS created_at_ms`,
        [
          input.payoutId,
          input.partnerId,
          input.idempotencyKey,
          input.transferMode,
          input.amount,
          masked,
          ifsc,
          upiId ?? null,
        ]
      );

      return {
        kind: 'reserved' as const,
        payout: this.mapPayoutRow(payoutRows[0]),
        decryptedAccount: {
          accountHolderName: String(acc.account_holder_name),
          accountNumber: decryptedNumber,
          ifscCode: ifsc,
          upiId,
          existingBeneId: (acc.cashfree_bene_id as string | null) ?? null,
        },
      };
    });
  }

  async finalizePayoutTransfer(input: {
    payoutId: string;
    partnerId: string;
    status: 'processing' | 'success';
    transferId: string;
    utr?: string;
    beneficiaryId: string;
    provider: string;
  }): Promise<PayoutRecord> {
    return this.db.withTransaction(async (tx) => {
      await tx.query(
        `UPDATE partner_payout_accounts
         SET cashfree_bene_id = $1, payout_verified = TRUE, updated_at = NOW()
         WHERE partner_id = $2`,
        [input.beneficiaryId, input.partnerId]
      );

      const { rows } = await tx.query(
        `UPDATE partner_payouts
         SET status = $1, gateway_transfer_id = $2, gateway_utr = $3,
             gateway_provider = $4, updated_at = NOW()
         WHERE id = $5
         RETURNING *, (EXTRACT(EPOCH FROM created_at) * 1000)::bigint AS created_at_ms`,
        [input.status, input.transferId, input.utr ?? null, input.provider, input.payoutId]
      );
      return this.mapPayoutRow(rows[0]);
    });
  }

  async failAndRefundPayout(
    payoutId: string,
    status: 'failed' | 'reversed',
    reason: string
  ): Promise<PayoutRecord | null> {
    return this.db.withTransaction(async (tx) => {
      const { rows: existing } = await tx.query(
        'SELECT * FROM partner_payouts WHERE id = $1 FOR UPDATE',
        [payoutId]
      );
      const row = existing[0];
      if (!row) return null;

      if (row.status === 'failed' || row.status === 'reversed') {
        const { rows } = await tx.query(
          `SELECT *, (EXTRACT(EPOCH FROM created_at) * 1000)::bigint AS created_at_ms
           FROM partner_payouts WHERE id = $1`,
          [payoutId]
        );
        return this.mapPayoutRow(rows[0]);
      }

      const { rows } = await tx.query(
        `UPDATE partner_payouts
         SET status = $1, failure_reason = $2, updated_at = NOW()
         WHERE id = $3
         RETURNING *, (EXTRACT(EPOCH FROM created_at) * 1000)::bigint AS created_at_ms`,
        [status, reason, payoutId]
      );

      await tx.query(
        `INSERT INTO partner_ledger (id, partner_id, booking_or_order_id, entry_type, amount, note)
         VALUES ($1,$2,$3,'adjustment',$4,$5)
         ON CONFLICT (id) DO NOTHING`,
        [
          `adj-refund-${payoutId}`,
          String(row.partner_id),
          payoutId,
          Number(row.amount),
          `Payout ${status}: ${reason}`,
        ]
      );

      return this.mapPayoutRow(rows[0]);
    });
  }

  async markPayoutSuccessFromWebhook(
    payoutId: string,
    utr?: string
  ): Promise<PayoutRecord | null> {
    const { rows } = await this.db.query(
      `UPDATE partner_payouts
       SET status = 'success', gateway_utr = COALESCE($1, gateway_utr), updated_at = NOW()
       WHERE id = $2
       RETURNING *, (EXTRACT(EPOCH FROM created_at) * 1000)::bigint AS created_at_ms`,
      [utr ?? null, payoutId]
    );
    return rows[0] ? this.mapPayoutRow(rows[0]) : null;
  }
}

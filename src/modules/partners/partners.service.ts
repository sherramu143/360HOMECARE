import crypto from 'node:crypto';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/errors.js';
import {
  type AuthUser,
  type GovIdType,
  validateGovIdFormat,
} from '../../utils/security.js';
import type { AuditService } from '../audit/audit.service.js';
import type { CashfreeClient } from '../payments/cashfree.client.js';
import type { StateService } from '../state/state.service.js';
import type { PartnersRepository } from './partners.repository.js';

export class PartnersService {
  constructor(
    private readonly repo: PartnersRepository,
    private readonly audit: AuditService,
    private readonly state: StateService,
    private readonly cashfree: CashfreeClient
  ) {}

  async getMyProfile(phone: string) {
    const partner = await this.repo.findProfileByPhone(phone);
    return { partner };
  }

  async updateMyPhoto(actor: AuthUser, photoUri: string) {
    const updated = await this.repo.updatePhoto(actor.phone, photoUri);
    if (!updated) {
      throw new NotFoundError('Partner profile not found for this mobile');
    }
    await this.audit.log(actor.phone, actor.role, 'PARTNER_PHOTO_UPDATED', String(updated.id));
    const state = await this.state.getState(actor);
    return { partner: updated, state };
  }

  async registerPartner(
    actor: AuthUser,
    input: {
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
    }
  ) {
    if (!validateGovIdFormat(input.govIdType, input.idProofNumber)) {
      throw new BadRequestError(
        `Invalid ${input.govIdType.replace('_', ' ')} ID number format`
      );
    }

    if (await this.repo.existsByPhone(input.phone)) {
      throw new ConflictError(
        'A partner profile for this mobile number is already registered.'
      );
    }

    const partner = await this.repo.register(input);
    await this.audit.log(
      actor.phone,
      actor.role,
      'PARTNER_REGISTERED_PENDING_KYC',
      String(partner.id),
      `govIdType=${input.govIdType}`
    );
    const state = await this.state.getState(actor);
    return { partner, state };
  }

  async getMyPayoutAccount(actor: AuthUser) {
    const partner = await this.repo.findProfileByPhone(actor.phone);
    if (!partner) {
      throw new NotFoundError('Partner profile not found for this mobile');
    }
    const payoutAccount = await this.repo.getMaskedPayoutAccount(String(partner.id));
    return { payoutAccount };
  }

  async saveMyPayoutAccount(
    actor: AuthUser,
    input: {
      accountHolderName: string;
      bankName: string;
      accountNumber: string;
      ifscCode: string;
      upiId?: string;
    }
  ) {
    const partner = await this.repo.findProfileByPhone(actor.phone);
    if (!partner) {
      throw new NotFoundError('Partner profile not found for this mobile');
    }

    const payoutAccount = await this.repo.upsertPayoutAccount(String(partner.id), input);
    await this.audit.log(
      actor.phone,
      actor.role,
      'PARTNER_PAYOUT_ACCOUNT_SAVED',
      String(partner.id),
      `bank=${payoutAccount.bankName};masked=${payoutAccount.accountNumberMasked}`
    );
    return { payoutAccount };
  }

  async getEarnings(actor: AuthUser) {
    const partner = await this.repo.findProfileByPhone(actor.phone);
    return this.repo.getEarnings(partner ? String(partner.id) : null);
  }

  async listMyPayouts(actor: AuthUser) {
    const partner = await this.repo.findProfileByPhone(actor.phone);
    if (!partner) {
      return { payouts: [] };
    }
    const payouts = await this.repo.listPayouts(String(partner.id));
    return { payouts };
  }

  async requestPayout(
    actor: AuthUser,
    input: {
      amount: number;
      transferMode: 'bank_imps' | 'upi';
      idempotencyKey?: string;
    }
  ) {
    const partner = await this.repo.findProfileByPhone(actor.phone);
    if (!partner) {
      throw new NotFoundError('Partner profile not found for this mobile');
    }

    const partnerId = String(partner.id);
    const idempotencyKey =
      input.idempotencyKey ||
      `po_${partnerId}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const payoutId = `PO-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`;

    let reservation;
    try {
      reservation = await this.repo.reserveAtomicPayout({
        partnerId,
        payoutId,
        idempotencyKey,
        amount: input.amount,
        transferMode: input.transferMode,
      });
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'PARTNER_NOT_FOUND') {
        throw new NotFoundError('Partner profile not found');
      }
      if (code === 'KYC_NOT_APPROVED') {
        throw new ForbiddenError('KYC approval is required before requesting payouts.');
      }
      if (code === 'PAYOUT_ACCOUNT_MISSING') {
        throw new BadRequestError('Please link your bank account before requesting a payout.');
      }
      if (code === 'UPI_ID_MISSING') {
        throw new BadRequestError('Please add a UPI ID to your payout account first.');
      }
      if (code.startsWith('INSUFFICIENT_BALANCE:')) {
        const available = code.split(':')[1] ?? '0';
        throw new BadRequestError(
          `Insufficient available balance (₹${available}) for ₹${input.amount} payout.`
        );
      }
      throw err;
    }

    if (reservation.kind === 'existing') {
      const earnings = await this.repo.getEarnings(partnerId);
      return { payout: reservation.payout, earnings, idempotentReplay: true };
    }

    try {
      const transfer = await this.cashfree.executePartnerPayout({
        partnerId,
        partnerName: String(partner.name),
        partnerPhone: String(partner.phone),
        payoutId: reservation.payout.id,
        idempotencyKey,
        amountInr: input.amount,
        transferMode: input.transferMode,
        accountHolderName: reservation.decryptedAccount.accountHolderName,
        accountNumber: reservation.decryptedAccount.accountNumber,
        ifscCode: reservation.decryptedAccount.ifscCode,
        upiId: reservation.decryptedAccount.upiId,
        existingBeneId: reservation.decryptedAccount.existingBeneId,
      });

      const finalized = await this.repo.finalizePayoutTransfer({
        payoutId: reservation.payout.id,
        partnerId,
        status: transfer.status,
        transferId: transfer.transferId,
        utr: transfer.utr,
        beneficiaryId: transfer.beneficiaryId,
        provider: transfer.provider,
      });

      await this.audit.log(
        actor.phone,
        actor.role,
        'PARTNER_PAYOUT_REQUESTED',
        finalized.id,
        `amount=${input.amount};mode=${input.transferMode};provider=${transfer.provider};status=${finalized.status}`
      );

      const earnings = await this.repo.getEarnings(partnerId);
      return { payout: finalized, earnings };
    } catch (gatewayErr) {
      const reason =
        gatewayErr instanceof Error ? gatewayErr.message : 'Payout gateway rejected transfer';
      await this.repo.failAndRefundPayout(reservation.payout.id, 'failed', reason);
      await this.audit.log(
        actor.phone,
        actor.role,
        'PARTNER_PAYOUT_FAILED',
        reservation.payout.id,
        reason
      );
      throw gatewayErr;
    }
  }

  async handleCashfreePayoutWebhook(
    rawBody: string,
    timestamp: string,
    signature: string
  ) {
    if (!this.cashfree.verifyPayoutWebhook(timestamp, rawBody, signature)) {
      throw new BadRequestError('Invalid Cashfree payout webhook signature');
    }

    const payload = JSON.parse(rawBody) as {
      event?: string;
      transferId?: string;
      utr?: string;
      reason?: string;
      data?: {
        transferId?: string;
        utr?: string;
        reason?: string;
      };
    };

    const eventType = String(payload.event ?? '').toUpperCase();
    const transferId = payload.data?.transferId ?? payload.transferId;
    const utr = payload.data?.utr ?? payload.utr;
    const reason = payload.data?.reason ?? payload.reason ?? 'Transfer failed';

    if (!transferId) {
      return { received: true, ignored: true };
    }

    if (eventType === 'TRANSFER_SUCCESS') {
      const updated = await this.repo.markPayoutSuccessFromWebhook(transferId, utr);
      return { received: true, payout: updated };
    }

    if (eventType === 'TRANSFER_FAILED' || eventType === 'TRANSFER_REVERSED') {
      const status = eventType === 'TRANSFER_REVERSED' ? 'reversed' : 'failed';
      const updated = await this.repo.failAndRefundPayout(transferId, status, reason);
      return { received: true, payout: updated };
    }

    return { received: true, event: eventType };
  }
}

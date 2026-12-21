import { BadRequestError } from '../../utils/errors.js';
import {
  getPaymentSecret,
  verifyCashfreeWebhookSignature,
} from '../../utils/security.js';

export interface CashfreePgOrderResult {
  gateway: 'cashfree' | 'sandbox';
  environment: 'sandbox' | 'production';
  cfOrderId?: string;
  paymentSessionId?: string;
  orderStatus: string;
}

export interface CashfreePgOrderStatusResult {
  gateway: 'cashfree' | 'sandbox';
  environment: 'sandbox' | 'production';
  orderId: string;
  cfOrderId?: string;
  orderStatus: string;
  cfPaymentId?: string;
}

export interface CashfreePayoutTransferResult {
  provider: 'cashfree' | 'sandbox';
  transferId: string;
  status: 'processing' | 'success';
  utr?: string;
  beneficiaryId: string;
}

export class CashfreeClient {
  private get envMode(): 'sandbox' | 'production' {
    return process.env.CASHFREE_ENV === 'production' ? 'production' : 'sandbox';
  }

  private get pgBaseUrl(): string {
    return this.envMode === 'production'
      ? 'https://api.cashfree.com/pg'
      : 'https://sandbox.cashfree.com/pg';
  }

  private get payoutBaseUrl(): string {
    return this.envMode === 'production'
      ? 'https://payout-api.cashfree.com/payout'
      : 'https://payout-gamma.cashfree.com/payout';
  }

  hasPgCredentials(): boolean {
    return Boolean(
      process.env.CASHFREE_APP_ID?.trim() && process.env.CASHFREE_SECRET_KEY?.trim()
    );
  }

  hasPayoutCredentials(): boolean {
    return Boolean(
      process.env.CASHFREE_PAYOUT_CLIENT_ID?.trim() &&
        process.env.CASHFREE_PAYOUT_CLIENT_SECRET?.trim()
    );
  }

  async createPgOrder(input: {
    orderId: string;
    amountInr: number;
    customerId: string;
    customerPhone: string;
    customerEmail?: string;
    orderNote?: string;
  }): Promise<CashfreePgOrderResult> {
    if (!this.hasPgCredentials()) {
      return {
        gateway: 'sandbox',
        environment: this.envMode,
        orderStatus: 'ACTIVE',
      };
    }

    const res = await fetch(`${this.pgBaseUrl}/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-version': '2023-08-01',
        'x-client-id': process.env.CASHFREE_APP_ID!.trim(),
        'x-client-secret': process.env.CASHFREE_SECRET_KEY!.trim(),
      },
      body: JSON.stringify({
        order_id: input.orderId,
        order_amount: input.amountInr,
        order_currency: 'INR',
        customer_details: {
          customer_id: input.customerId,
          customer_phone: input.customerPhone.replace(/\D/g, '').slice(-10) || '9999999999',
          ...(input.customerEmail ? { customer_email: input.customerEmail } : {}),
        },
        order_note: input.orderNote ?? 'Nearby360 Service Order',
      }),
    });

    const data = (await res.json()) as {
      cf_order_id?: string | number;
      payment_session_id?: string;
      order_status?: string;
      message?: string;
    };

    if (!res.ok) {
      throw new BadRequestError(
        data.message || `Cashfree PG order creation failed (${res.status})`
      );
    }

    return {
      gateway: 'cashfree',
      environment: this.envMode,
      cfOrderId: data.cf_order_id ? String(data.cf_order_id) : undefined,
      paymentSessionId: data.payment_session_id,
      orderStatus: data.order_status ?? 'ACTIVE',
    };
  }

  async getPgOrderStatus(orderId: string): Promise<CashfreePgOrderStatusResult> {
    if (!this.hasPgCredentials()) {
      return {
        gateway: 'sandbox',
        environment: this.envMode,
        orderId,
        orderStatus: 'ACTIVE',
      };
    }

    const encodedId = encodeURIComponent(orderId);
    const headers = {
      'Content-Type': 'application/json',
      'x-api-version': '2023-08-01',
      'x-client-id': process.env.CASHFREE_APP_ID!.trim(),
      'x-client-secret': process.env.CASHFREE_SECRET_KEY!.trim(),
    };

    const res = await fetch(`${this.pgBaseUrl}/orders/${encodedId}`, {
      method: 'GET',
      headers,
    });

    const data = (await res.json()) as {
      cf_order_id?: string | number;
      order_status?: string;
      message?: string;
    };

    if (!res.ok) {
      throw new BadRequestError(
        data.message || `Cashfree PG status lookup failed (${res.status})`
      );
    }

    const orderStatus = String(data.order_status ?? 'ACTIVE').toUpperCase();
    let cfPaymentId: string | undefined;

    if (orderStatus === 'PAID') {
      try {
        const payRes = await fetch(`${this.pgBaseUrl}/orders/${encodedId}/payments`, {
          method: 'GET',
          headers,
        });
        if (payRes.ok) {
          const payments = (await payRes.json()) as Array<{
            cf_payment_id?: string | number;
            payment_status?: string;
          }>;
          const successPay = payments.find(
            (p) => String(p.payment_status ?? '').toUpperCase() === 'SUCCESS'
          );
          const firstPay = successPay ?? payments[0];
          if (firstPay?.cf_payment_id) {
            cfPaymentId = String(firstPay.cf_payment_id);
          }
        }
      } catch {
        // Fallback below if /payments lookup fails after /orders returned PAID
      }
    }

    return {
      gateway: 'cashfree',
      environment: this.envMode,
      orderId,
      cfOrderId: data.cf_order_id ? String(data.cf_order_id) : undefined,
      orderStatus,
      cfPaymentId,
    };
  }

  private async getPayoutBearerToken(): Promise<string> {
    const res = await fetch(`${this.payoutBaseUrl}/v1/authorize`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Client-Id': process.env.CASHFREE_PAYOUT_CLIENT_ID!.trim(),
        'X-Client-Secret': process.env.CASHFREE_PAYOUT_CLIENT_SECRET!.trim(),
      },
    });
    const data = (await res.json()) as {
      status?: string;
      message?: string;
      data?: { token?: string };
    };
    if (!res.ok || !data.data?.token) {
      throw new BadRequestError(
        data.message || 'Cashfree Payout authorization failed'
      );
    }
    return data.data.token;
  }

  async executePartnerPayout(input: {
    partnerId: string;
    partnerName: string;
    partnerPhone: string;
    payoutId: string;
    idempotencyKey: string;
    amountInr: number;
    transferMode: 'bank_imps' | 'upi';
    accountHolderName: string;
    accountNumber: string;
    ifscCode: string;
    upiId?: string;
    existingBeneId?: string | null;
  }): Promise<CashfreePayoutTransferResult> {
    const beneficiaryId =
      input.existingBeneId ||
      `NB360_${input.partnerId.replace(/[^a-zA-Z0-9_]/g, '_')}`.slice(0, 48);

    if (!this.hasPayoutCredentials()) {
      if (
        process.env.NODE_ENV === 'production' &&
        process.env.CASHFREE_PAYOUT_SIMULATION !== 'true'
      ) {
        throw new BadRequestError(
          'Cashfree Payout credentials are not configured on the server.'
        );
      }

      return {
        provider: 'sandbox',
        transferId: `cf_sim_${input.payoutId}`,
        status: 'success',
        utr: `UTR${Date.now().toString().slice(-10)}`,
        beneficiaryId,
      };
    }

    const token = await this.getPayoutBearerToken();
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };

    // Ensure beneficiary exists in Cashfree Payouts (ignore already-exists conflict)
    const beneRes = await fetch(`${this.payoutBaseUrl}/v1/addBeneficiary`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        beneId: beneficiaryId,
        name: input.accountHolderName,
        email: 'partner@nearby360.local',
        phone: input.partnerPhone.replace(/\D/g, '').slice(-10) || '9999999999',
        bankAccount: input.accountNumber,
        ifsc: input.ifscCode,
        ...(input.upiId ? { vpa: input.upiId } : {}),
        address1: 'India',
      }),
    });
    if (!beneRes.ok && beneRes.status !== 409) {
      const errData = (await beneRes.json().catch(() => ({}))) as { message?: string };
      if (errData.message && !/already/i.test(errData.message)) {
        throw new BadRequestError(errData.message);
      }
    }

    const transferRes = await fetch(`${this.payoutBaseUrl}/v1.2/requestTransfer`, {
      method: 'POST',
      headers: {
        ...authHeaders,
        'X-Idempotency-Key': input.idempotencyKey,
      },
      body: JSON.stringify({
        beneId: beneficiaryId,
        amount: String(input.amountInr),
        transferId: input.payoutId,
        transferMode: input.transferMode === 'upi' ? 'upi' : 'imps',
        remarks: `Nearby360 Partner Payout ${input.payoutId}`,
      }),
    });

    const transferData = (await transferRes.json()) as {
      status?: string;
      subCode?: string;
      message?: string;
      data?: { referenceId?: string; utr?: string };
    };

    if (!transferRes.ok || transferData.status === 'ERROR') {
      throw new BadRequestError(
        transferData.message || `Cashfree Payout transfer failed (${transferRes.status})`
      );
    }

    return {
      provider: 'cashfree',
      transferId: transferData.data?.referenceId
        ? String(transferData.data.referenceId)
        : input.payoutId,
      status: transferData.subCode === '200' ? 'success' : 'processing',
      utr: transferData.data?.utr,
      beneficiaryId,
    };
  }

  verifyPgWebhook(timestamp: string, rawBody: string, signature: string): boolean {
    const secret = process.env.CASHFREE_SECRET_KEY?.trim() || getPaymentSecret();
    return verifyCashfreeWebhookSignature(timestamp, rawBody, signature, secret);
  }

  verifyPayoutWebhook(timestamp: string, rawBody: string, signature: string): boolean {
    const secret =
      process.env.CASHFREE_PAYOUT_CLIENT_SECRET?.trim() || getPaymentSecret();
    return verifyCashfreeWebhookSignature(timestamp, rawBody, signature, secret);
  }
}

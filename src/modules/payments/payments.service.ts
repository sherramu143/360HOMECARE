import { BadRequestError, ForbiddenError, NotFoundError } from '../../utils/errors.js';
import {
  type AuthUser,
  signPaymentPayload,
  verifyPaymentSignature,
} from '../../utils/security.js';
import type { AuditService } from '../audit/audit.service.js';
import type { StateService } from '../state/state.service.js';
import type { CashfreeClient } from './cashfree.client.js';
import type { PaymentsRepository } from './payments.repository.js';

export class PaymentsService {
  constructor(
    private readonly repo: PaymentsRepository,
    private readonly audit: AuditService,
    private readonly state: StateService,
    private readonly cashfree?: CashfreeClient
  ) {}

  async createOrder(
    actor: AuthUser,
    input: { itemType: 'plan' | 'booking' | 'order'; itemId: string }
  ): Promise<Record<string, unknown>> {
    const order = await this.repo.createOrder(actor.phone, input.itemType, input.itemId);
    if (!order) {
      throw new BadRequestError('Invalid plan, booking, or order for payment');
    }

    const response: Record<string, unknown> = { order };

    if (this.cashfree?.hasPgCredentials()) {
      const cfOrder = await this.cashfree.createPgOrder({
        orderId: String(order.orderId),
        amountInr: Number(order.amount),
        customerId: actor.sub,
        customerPhone: actor.phone,
        orderNote: `Nearby360 ${input.itemType}:${input.itemId}`,
      });
      response.cashfree = cfOrder;
    } else if (process.env.NODE_ENV !== 'production') {
      const sandboxPaymentId = `pay_upi_${Date.now()}`;
      response.sandboxPayment = {
        paymentId: sandboxPaymentId,
        signature: signPaymentPayload(String(order.orderId), sandboxPaymentId),
      };
    }

    return response;
  }

  async verifyPayment(
    actor: AuthUser,
    input: { orderId: string; paymentId: string; signature: string }
  ) {
    const valid = verifyPaymentSignature(input.orderId, input.paymentId, input.signature);
    if (!valid) {
      await this.audit.log(actor.phone, actor.role, 'PAYMENT_SIGNATURE_INVALID', input.orderId);
      throw new BadRequestError('Invalid payment signature');
    }

    const paid = await this.repo.markPaid(input.orderId, input.paymentId);
    if (!paid) {
      throw new NotFoundError('Payment order not found');
    }

    await this.audit.log(
      actor.phone,
      'customer',
      'PAYMENT_VERIFIED',
      paid.orderId,
      `Paid Rs ${paid.amount} (${paid.itemType}:${paid.itemId})`
    );

    const state = await this.state.getState(actor);
    return { payment: paid, state };
  }

  async verifyCashfreeOrderStatus(actor: AuthUser, orderId: string) {
    const existing = await this.repo.findByOrderId(orderId);
    if (!existing) {
      throw new NotFoundError('Payment order not found');
    }
    if (existing.userPhone !== actor.phone && actor.role !== 'admin') {
      throw new ForbiddenError('Access denied for this payment order');
    }

    if (existing.status === 'paid') {
      const state = await this.state.getState(actor);
      return {
        paid: true,
        orderStatus: 'PAID',
        payment: existing,
        state,
      };
    }

    if (this.cashfree?.hasPgCredentials()) {
      const cfStatus = await this.cashfree.getPgOrderStatus(orderId);
      if (cfStatus.orderStatus === 'PAID') {
        const paid = await this.repo.markPaid(
          orderId,
          cfStatus.cfPaymentId ?? (cfStatus.cfOrderId ? `cf_order_${cfStatus.cfOrderId}` : `cf_${orderId}`)
        );
        if (paid) {
          await this.audit.log(
            actor.phone,
            actor.role,
            'CASHFREE_PAYMENT_VERIFIED',
            paid.orderId,
            `Paid Rs ${paid.amount} (${paid.itemType}:${paid.itemId})`
          );
        }
        const state = await this.state.getState(actor);
        return {
          paid: true,
          orderStatus: 'PAID',
          payment: paid,
          state,
        };
      }

      return {
        paid: false,
        orderStatus: cfStatus.orderStatus,
        payment: existing,
      };
    }

    return {
      paid: false,
      orderStatus: 'ACTIVE',
      payment: existing,
    };
  }

  async handleCashfreePgWebhook(rawBody: string, timestamp: string, signature: string) {
    if (!this.cashfree?.verifyPgWebhook(timestamp, rawBody, signature)) {
      throw new BadRequestError('Invalid Cashfree PG webhook signature');
    }

    const payload = JSON.parse(rawBody) as {
      type?: string;
      data?: {
        order?: { order_id?: string };
        payment?: { cf_payment_id?: string | number; payment_status?: string };
      };
    };

    const orderId = payload.data?.order?.order_id;
    const paymentId = payload.data?.payment?.cf_payment_id
      ? String(payload.data.payment.cf_payment_id)
      : undefined;
    const paymentStatus = String(payload.data?.payment?.payment_status ?? '').toUpperCase();

    if (
      orderId &&
      paymentId &&
      (payload.type === 'PAYMENT_SUCCESS_WEBHOOK' || paymentStatus === 'SUCCESS')
    ) {
      const paid = await this.repo.markPaid(orderId, paymentId);
      if (paid) {
        await this.audit.log(
          'cashfree-webhook',
          'admin',
          'CASHFREE_PAYMENT_VERIFIED',
          paid.orderId,
          `cf_payment_id=${paymentId}`
        );
      }
      return { received: true, payment: paid };
    }

    return { received: true, type: payload.type ?? 'ignored' };
  }
}

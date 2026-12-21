import type { DbClient } from '../../config/database.js';
import { PLAN_PRICES } from '../../db/catalog.js';

export class PaymentsRepository {
  constructor(private readonly db: DbClient) {}

  async createOrder(
    userPhone: string,
    itemType: 'plan' | 'booking' | 'order',
    itemId: string
  ): Promise<Record<string, unknown> | null> {
    let amount = 0;
    if (itemType === 'plan') {
      amount = PLAN_PRICES[itemId] ?? 0;
    } else if (itemType === 'booking') {
      const { rows } = await this.db.query<{ price: number }>(
        'SELECT price FROM bookings WHERE id = $1',
        [itemId]
      );
      amount = Number(rows[0]?.price ?? 0);
    } else if (itemType === 'order') {
      const { rows } = await this.db.query<{ total_amount: number }>(
        'SELECT total_amount FROM orders WHERE id = $1',
        [itemId]
      );
      amount = Number(rows[0]?.total_amount ?? 0);
    }
    if (amount <= 0) return null;

    const orderId = `order_${Date.now()}_${Math.floor(1000 + Math.random() * 8999)}`;
    await this.db.query(
      `INSERT INTO payment_orders (id, user_phone, item_type, item_id, amount, currency, status)
       VALUES ($1, $2, $3, $4, $5, 'INR', 'created')`,
      [orderId, userPhone, itemType, itemId, amount]
    );

    return {
      orderId,
      itemType,
      itemId,
      amount,
      currency: 'INR',
      status: 'created',
    };
  }

  async findByOrderId(orderId: string): Promise<{
    orderId: string;
    userPhone: string;
    itemType: string;
    itemId: string;
    amount: number;
    currency: string;
    status: string;
    paymentId?: string;
  } | null> {
    const { rows } = await this.db.query('SELECT * FROM payment_orders WHERE id = $1', [orderId]);
    const row = rows[0];
    if (!row) return null;
    return {
      orderId: String(row.id),
      userPhone: String(row.user_phone),
      itemType: String(row.item_type),
      itemId: String(row.item_id),
      amount: Number(row.amount),
      currency: String(row.currency ?? 'INR'),
      status: String(row.status),
      paymentId: row.payment_id ? String(row.payment_id) : undefined,
    };
  }

  async markPaid(
    orderId: string,
    paymentId: string
  ): Promise<{
    orderId: string;
    paymentId: string;
    itemType: string;
    itemId: string;
    amount: number;
    status: string;
  } | null> {
    const { rows } = await this.db.query('SELECT * FROM payment_orders WHERE id = $1', [orderId]);
    const order = rows[0];
    if (!order) return null;

    return this.db.withTransaction(async (tx) => {
      await tx.query(
        `UPDATE payment_orders SET status = 'paid', payment_id = COALESCE(payment_id, $1) WHERE id = $2`,
        [paymentId, orderId]
      );

      if (order.item_type === 'plan') {
        const userPhone = String(order.user_phone);
        const digits = userPhone.replace(/\D/g, '').slice(-10);
        await tx.query(
          `UPDATE user_profiles
           SET active_plan_id = $1, updated_at = NOW()
           WHERE RIGHT(REGEXP_REPLACE(phone, '\\D', '', 'g'), 10) = $2`,
          [String(order.item_id), digits]
        );
      } else if (order.item_type === 'order') {
        await tx.query(`UPDATE orders SET status = 'paid' WHERE id = $1`, [
          String(order.item_id),
        ]);
      }

      return {
        orderId,
        paymentId: String(order.payment_id ?? paymentId),
        itemType: String(order.item_type),
        itemId: String(order.item_id),
        amount: Number(order.amount),
        status: 'paid',
      };
    });
  }
}

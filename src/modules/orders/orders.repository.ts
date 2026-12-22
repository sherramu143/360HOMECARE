import type { DbClient } from '../../config/database.js';

export interface ProductOrderItem {
  productId: string;
  name: string;
  unitPrice: number;
  quantity: number;
}

export interface ProductOrder {
  id: string;
  businessId: string;
  businessName: string;
  address: string;
  paymentMethod: string;
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  status: string;
  createdAt: number;
  items: ProductOrderItem[];
}

export class OrdersRepository {
  constructor(private readonly db: DbClient) {}

  async createOrder(input: {
    userPhone: string;
    address: string;
    paymentMethod: string;
    items: { productId: string; quantity: number }[];
  }): Promise<ProductOrder | null> {
    if (!input.items.length) return null;

    let subtotal = 0;
    let businessId = 'biz-home-1';
    let businessName = 'Nearby360 Local Store';
    const resolvedItems: ProductOrderItem[] = [];

    for (const item of input.items) {
      const { rows } = await this.db.query(
        `SELECT p.*, b.name AS biz_name
         FROM products p
         JOIN businesses b ON b.id = p.business_id
         WHERE p.id = $1`,
        [item.productId]
      );
      const prod = rows[0];
      if (!prod) return null;
      const itemBizId = String(prod.business_id);
      if (resolvedItems.length > 0 && itemBizId !== businessId) {
        const err = new Error('Cart items must belong to a single shop.');
        (err as { code?: string }).code = 'MIXED_BUSINESS_CART';
        throw err;
      }
      const unitPrice = Number(prod.price);
      subtotal += unitPrice * item.quantity;
      businessId = itemBizId;
      businessName = String(prod.biz_name);
      resolvedItems.push({
        productId: String(prod.id),
        name: String(prod.name),
        unitPrice,
        quantity: item.quantity,
      });
    }

    const deliveryFee = subtotal >= 500 ? 0 : 29;
    const totalAmount = subtotal + deliveryFee;
    const orderId = `ORD-${Math.floor(10000 + Math.random() * 89999)}`;

    return this.db.withTransaction(async (tx) => {
      for (const ri of resolvedItems) {
        const dec = await tx.query(
          `UPDATE products SET stock = stock - $1
           WHERE id = $2 AND stock >= $1
           RETURNING id`,
          [ri.quantity, ri.productId]
        );
        if (dec.rows.length === 0) {
          const err = new Error(`Insufficient stock for ${ri.name}`);
          (err as { code?: string }).code = 'INSUFFICIENT_STOCK';
          throw err;
        }
      }

      const { rows } = await tx.query<{ created_at_ms: string }>(
        `INSERT INTO orders (
          id, user_phone, business_id, business_name, address, payment_method,
          subtotal, delivery_fee, total_amount, status
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'confirmed')
        RETURNING (EXTRACT(EPOCH FROM created_at) * 1000)::bigint AS created_at_ms`,
        [
          orderId,
          input.userPhone,
          businessId,
          businessName,
          input.address.trim(),
          input.paymentMethod,
          subtotal,
          deliveryFee,
          totalAmount,
        ]
      );

      for (let idx = 0; idx < resolvedItems.length; idx++) {
        const ri = resolvedItems[idx];
        await tx.query(
          `INSERT INTO order_items (
            id, order_id, product_id, product_name_snapshot, unit_price_snapshot, quantity
          ) VALUES ($1,$2,$3,$4,$5,$6)`,
          [`${orderId}-${idx}`, orderId, ri.productId, ri.name, ri.unitPrice, ri.quantity]
        );
      }

      await tx.query(
        `INSERT INTO notification_outbox (id, event_type, recipient_phone, payload_json)
         VALUES ($1, 'ORDER_CREATED', $2, $3)`,
        [
          `out-${Date.now()}-${Math.floor(Math.random() * 999)}`,
          input.userPhone,
          JSON.stringify({ orderId, businessId, totalAmount }),
        ]
      );

      return {
        id: orderId,
        businessId,
        businessName,
        address: input.address.trim(),
        paymentMethod: input.paymentMethod,
        subtotal,
        deliveryFee,
        totalAmount,
        status: 'confirmed',
        createdAt: Number(rows[0]?.created_at_ms ?? Date.now()),
        items: resolvedItems,
      };
    });
  }

  async listOrders(filters?: {
    userPhone?: string;
    businessId?: string;
  }): Promise<ProductOrder[]> {
    const clauses: string[] = [];
    const params: unknown[] = [];
    if (filters?.userPhone) {
      const digits = filters.userPhone.replace(/\D/g, '').slice(-10);
      params.push(digits);
      clauses.push(`RIGHT(REGEXP_REPLACE(user_phone, '\\D', '', 'g'), 10) = $${params.length}`);
    }
    if (filters?.businessId) {
      params.push(filters.businessId);
      clauses.push(`business_id = $${params.length}`);
    }
    const where = clauses.length > 0 ? ` WHERE ${clauses.join(' AND ')}` : '';
    const [ordersRes, itemsRes] = await Promise.all([
      this.db.query(
        `SELECT *, (EXTRACT(EPOCH FROM created_at) * 1000)::bigint AS created_at_ms
         FROM orders${where} ORDER BY created_at DESC`,
        params
      ),
      this.db.query('SELECT * FROM order_items'),
    ]);

    return ordersRes.rows.map((o) => ({
      id: String(o.id),
      businessId: String(o.business_id),
      businessName: String(o.business_name),
      address: String(o.address),
      paymentMethod: String(o.payment_method),
      subtotal: Number(o.subtotal),
      deliveryFee: Number(o.delivery_fee),
      totalAmount: Number(o.total_amount),
      status: String(o.status),
      createdAt: Number(o.created_at_ms),
      items: itemsRes.rows
        .filter((i) => i.order_id === o.id)
        .map((i) => ({
          productId: String(i.product_id),
          name: String(i.product_name_snapshot),
          unitPrice: Number(i.unit_price_snapshot),
          quantity: Number(i.quantity),
        })),
    }));
  }

  async findBusinessIdByOwner(
    ownerUserId: string,
    ownerPhone: string
  ): Promise<string | null> {
    const digits = ownerPhone.replace(/\D/g, '').slice(-10);
    const { rows } = await this.db.query<{ id: string }>(
      `SELECT id FROM businesses
       WHERE owner_user_id = $1
          OR RIGHT(REGEXP_REPLACE(phone, '\\D', '', 'g'), 10) = $2
       ORDER BY created_at DESC
       LIMIT 1`,
      [ownerUserId, digits]
    );
    return rows[0]?.id ?? null;
  }

  async findOrderById(
    id: string
  ): Promise<{ id: string; businessId: string; status: string } | null> {
    const { rows } = await this.db.query<{
      id: string;
      business_id: string;
      status: string;
    }>('SELECT id, business_id, status FROM orders WHERE id = $1', [id]);
    if (!rows[0]) return null;
    return { id: rows[0].id, businessId: rows[0].business_id, status: rows[0].status };
  }

  async updateOrderStatus(
    id: string,
    status: string,
    actorId?: string,
    actorRole?: string
  ): Promise<ProductOrder | null> {
    return this.db.withTransaction(async (tx) => {
      const currentRes = await tx.query<{ status: string; user_phone: string }>(
        'SELECT status, user_phone FROM orders WHERE id = $1',
        [id]
      );
      const current = currentRes.rows[0];
      if (!current) return null;

      const { rows } = await tx.query(
        `UPDATE orders SET status = $1 WHERE id = $2
         RETURNING *, (EXTRACT(EPOCH FROM created_at) * 1000)::bigint AS created_at_ms`,
        [status, id]
      );
      const o = rows[0];
      if (!o) return null;

      const itemsRes = await tx.query('SELECT * FROM order_items WHERE order_id = $1', [id]);

      // Release reserved stock when cancelling an order
      if (status === 'cancelled' && current.status !== 'cancelled') {
        for (const item of itemsRes.rows) {
          await tx.query('UPDATE products SET stock = stock + $1 WHERE id = $2', [
            Number(item.quantity),
            String(item.product_id),
          ]);
        }
      }

      await tx.query(
        `INSERT INTO order_status_history (id, order_id, from_status, to_status, actor_id, actor_role)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [
          `osh-${Date.now()}-${Math.floor(Math.random() * 999)}`,
          id,
          current.status,
          status,
          actorId ?? null,
          actorRole ?? null,
        ]
      );
      await tx.query(
        `INSERT INTO notification_outbox (id, event_type, recipient_phone, payload_json)
         VALUES ($1,$2,$3,$4)`,
        [
          `out-${Date.now()}-${Math.floor(Math.random() * 999)}`,
          `ORDER_${status.toUpperCase()}`,
          current.user_phone,
          JSON.stringify({ orderId: id, fromStatus: current.status, toStatus: status }),
        ]
      );

      return {
        id: String(o.id),
        businessId: String(o.business_id),
        businessName: String(o.business_name),
        address: String(o.address),
        paymentMethod: String(o.payment_method),
        subtotal: Number(o.subtotal),
        deliveryFee: Number(o.delivery_fee),
        totalAmount: Number(o.total_amount),
        status: String(o.status),
        createdAt: Number(o.created_at_ms),
        items: itemsRes.rows.map((i) => ({
          productId: String(i.product_id),
          name: String(i.product_name_snapshot),
          unitPrice: Number(i.unit_price_snapshot),
          quantity: Number(i.quantity),
        })),
      };
    });
  }
}

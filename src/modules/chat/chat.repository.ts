import type { DbClient } from '../../config/database.js';

export interface ChatMessage {
  id: string;
  partnerId: string;
  senderRole: 'customer' | 'partner';
  senderName: string;
  body: string;
  createdAt: number;
}

export class ChatRepository {
  constructor(private readonly db: DbClient) {}

  async canAccessPartnerChat(
    actorUserId: string,
    actorPhone: string,
    isAdmin: boolean,
    partnerId: string
  ): Promise<boolean> {
    if (isAdmin) return true;
    const digits = actorPhone.replace(/\D/g, '').slice(-10);

    // Owning technician
    const techRes = await this.db.query(
      `SELECT id FROM technicians
       WHERE id = $1 AND RIGHT(REGEXP_REPLACE(phone, '\\D', '', 'g'), 10) = $2
       LIMIT 1`,
      [partnerId, digits]
    );
    if (techRes.rows.length > 0) return true;

    // Owning local business
    const bizRes = await this.db.query(
      `SELECT id FROM businesses
       WHERE id = $1 AND (
         owner_user_id = $2
         OR RIGHT(REGEXP_REPLACE(phone, '\\D', '', 'g'), 10) = $3
       )
       LIMIT 1`,
      [partnerId, actorUserId, digits]
    );
    if (bizRes.rows.length > 0) return true;

    // Customer with an active or completed booking with this technician
    const bookingRes = await this.db.query(
      `SELECT id FROM bookings
       WHERE user_id = $1 AND technician_id = $2 AND status <> 'cancelled'
       LIMIT 1`,
      [actorUserId, partnerId]
    );
    if (bookingRes.rows.length > 0) return true;

    // Customer with an order from this business
    const orderRes = await this.db.query(
      `SELECT id FROM orders
       WHERE business_id = $1 AND RIGHT(REGEXP_REPLACE(user_phone, '\\D', '', 'g'), 10) = $2
         AND status <> 'cancelled'
       LIMIT 1`,
      [partnerId, digits]
    );
    return orderRes.rows.length > 0;
  }

  async getMessages(partnerId: string): Promise<ChatMessage[]> {
    const { rows } = await this.db.query(
      `SELECT id, partner_id, sender_role, sender_name, body,
              (EXTRACT(EPOCH FROM created_at) * 1000)::bigint AS created_at_ms
       FROM messages
       WHERE partner_id = $1
       ORDER BY created_at ASC`,
      [partnerId]
    );
    return rows.map((m) => ({
      id: String(m.id),
      partnerId: String(m.partner_id),
      senderRole: m.sender_role as 'customer' | 'partner',
      senderName: String(m.sender_name),
      body: String(m.body),
      createdAt: Number(m.created_at_ms),
    }));
  }

  async sendMessage(input: {
    partnerId: string;
    senderRole: 'customer' | 'partner';
    senderName: string;
    body: string;
  }): Promise<ChatMessage> {
    const id = `msg-${Date.now()}-${Math.floor(Math.random() * 999)}`;
    const { rows } = await this.db.query<{ created_at_ms: string }>(
      `INSERT INTO messages (id, partner_id, sender_role, sender_name, body)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING (EXTRACT(EPOCH FROM created_at) * 1000)::bigint AS created_at_ms`,
      [id, input.partnerId, input.senderRole, input.senderName, input.body.trim()]
    );
    return {
      id,
      partnerId: input.partnerId,
      senderRole: input.senderRole,
      senderName: input.senderName,
      body: input.body.trim(),
      createdAt: Number(rows[0]?.created_at_ms ?? Date.now()),
    };
  }
}

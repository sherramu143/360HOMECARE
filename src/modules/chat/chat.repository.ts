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

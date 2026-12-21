import type { DbClient } from '../../config/database.js';

export interface AuditLogEntry {
  id: string;
  actorPhone: string;
  actorRole: string;
  action: string;
  targetId?: string;
  meta?: string;
  createdAt: number;
}

export class AuditRepository {
  constructor(private readonly db: DbClient) {}

  async insert(input: {
    actorPhone: string;
    actorRole: string;
    action: string;
    targetId?: string;
    meta?: string;
  }): Promise<void> {
    const id = `aud-${Date.now()}-${Math.floor(Math.random() * 9999)}`;
    await this.db.query(
      `INSERT INTO audit_logs (id, actor_phone, actor_role, action, target_id, meta)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        id,
        input.actorPhone,
        input.actorRole,
        input.action,
        input.targetId ?? null,
        input.meta ?? null,
      ]
    );
  }

  async listRecent(limit = 40): Promise<AuditLogEntry[]> {
    const { rows } = await this.db.query(
      `SELECT id, actor_phone, actor_role, action, target_id, meta,
              (EXTRACT(EPOCH FROM created_at) * 1000)::bigint AS created_at_ms
       FROM audit_logs
       ORDER BY created_at DESC
       LIMIT $1`,
      [limit]
    );
    return rows.map((r) => ({
      id: String(r.id),
      actorPhone: String(r.actor_phone),
      actorRole: String(r.actor_role),
      action: String(r.action),
      targetId: (r.target_id as string | null) ?? undefined,
      meta: (r.meta as string | null) ?? undefined,
      createdAt: Number(r.created_at_ms),
    }));
  }
}

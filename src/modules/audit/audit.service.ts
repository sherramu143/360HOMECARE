import type { AuditLogEntry, AuditRepository } from './audit.repository.js';

export class AuditService {
  constructor(private readonly repo: AuditRepository) {}

  async log(
    actorPhone: string,
    actorRole: string,
    action: string,
    targetId?: string,
    meta?: string
  ): Promise<void> {
    await this.repo.insert({ actorPhone, actorRole, action, targetId, meta });
  }

  async getRecentLogs(limit = 40): Promise<AuditLogEntry[]> {
    return this.repo.listRecent(limit);
  }
}

import { NotFoundError } from '../../utils/errors.js';
import type { AuthUser } from '../../utils/security.js';
import type { AuditService } from '../audit/audit.service.js';
import type { PartnersRepository } from '../partners/partners.repository.js';
import type { StateService } from '../state/state.service.js';
import type { AdminRepository } from './admin.repository.js';

export class AdminService {
  constructor(
    private readonly adminRepo: AdminRepository,
    private readonly partnersRepo: PartnersRepository,
    private readonly audit: AuditService,
    private readonly state: StateService
  ) {}

  async getAnalytics() {
    const analytics = await this.adminRepo.getAnalytics();
    return { analytics };
  }

  async listPartners() {
    const partners = await this.partnersRepo.listAllForAdmin();
    return { partners };
  }

  async updatePartnerKyc(
    actor: AuthUser,
    partnerId: string,
    status: 'approved' | 'rejected'
  ) {
    const updated = await this.partnersRepo.updateKyc(partnerId, status);
    if (!updated) throw new NotFoundError('Partner not found');

    await this.audit.log(
      actor.phone,
      'admin',
      `PARTNER_KYC_${status.toUpperCase()}`,
      partnerId,
      `Partner ${updated.name} marked ${status}`
    );

    const state = await this.state.getState(actor);
    return { partner: updated, state };
  }

  async getAuditLogs(limit = 40) {
    const logs = await this.audit.getRecentLogs(limit);
    return { logs };
  }
}

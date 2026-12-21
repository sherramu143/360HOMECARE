import { NotFoundError } from '../../utils/errors.js';
import type { AuthUser } from '../../utils/security.js';
import type { AuditService } from '../audit/audit.service.js';
import type {
  HouseholdProfileUpdate,
  StateRepository,
  UserAddress,
} from './state.repository.js';

export class StateService {
  constructor(
    private readonly repo: StateRepository,
    private readonly audit: AuditService
  ) {}

  async getState(actor: AuthUser): Promise<Record<string, unknown>> {
    return this.repo.getState(actor);
  }

  async updateProfile(
    actor: AuthUser,
    input: HouseholdProfileUpdate
  ): Promise<Record<string, unknown>> {
    await this.repo.updateProfile(actor, input);
    await this.audit.log(actor.phone, actor.role, 'PROFILE_UPDATED');
    return this.repo.getState(actor);
  }

  async subscribePlan(
    actor: AuthUser,
    planId: string | null
  ): Promise<Record<string, unknown>> {
    await this.repo.subscribePlan(actor, planId);
    await this.audit.log(actor.phone, actor.role, 'PLAN_SUBSCRIBED', planId ?? 'none');
    return this.repo.getState(actor);
  }

  async listAddresses(userId: string): Promise<UserAddress[]> {
    return this.repo.listAddresses(userId);
  }

  async addAddress(
    userId: string,
    input: { label: string; locality: string; fullAddress: string; isDefault: boolean }
  ): Promise<UserAddress> {
    return this.repo.addAddress({ userId, ...input });
  }

  async deleteAddress(id: string, userId: string): Promise<void> {
    const deleted = await this.repo.deleteAddress(id, userId);
    if (!deleted) {
      throw new NotFoundError('Address not found');
    }
  }

  async resetSeedData(actor: AuthUser): Promise<Record<string, unknown>> {
    await this.audit.log(actor.phone, actor.role, 'DATA_RESET');
    await this.repo.reset();
    return this.repo.getState(actor);
  }
}

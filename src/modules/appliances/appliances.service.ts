import { NotFoundError } from '../../utils/errors.js';
import type { AuthUser } from '../../utils/security.js';
import type { StateService } from '../state/state.service.js';
import type { AppliancesRepository } from './appliances.repository.js';

export class AppliancesService {
  constructor(
    private readonly repo: AppliancesRepository,
    private readonly state: StateService
  ) {}

  async addAppliance(
    actor: AuthUser,
    input: {
      name: string;
      brand: string;
      model: string;
      categoryId: string;
      warrantyExpiry: string;
      serialNumber: string;
    }
  ) {
    const appliance = await this.repo.add(actor.sub, input);
    const state = await this.state.getState(actor);
    return { appliance, state };
  }

  async deleteAppliance(actor: AuthUser, id: string) {
    const removed = await this.repo.delete(id, actor.sub, actor.role === 'admin');
    if (!removed) throw new NotFoundError('Appliance not found');
    const state = await this.state.getState(actor);
    return { deleted: true, state };
  }
}

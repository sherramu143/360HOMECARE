import { ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors.js';
import type { AuthUser } from '../../utils/security.js';
import type { StateService } from '../state/state.service.js';
import type { QuotesRepository } from './quotes.repository.js';

export class QuotesService {
  constructor(
    private readonly repo: QuotesRepository,
    private readonly state: StateService
  ) {}

  async createQuoteRequest(
    actor: AuthUser,
    input: {
      serviceId: string;
      preferredSlot: string;
      address: string;
    }
  ) {
    const quote = await this.repo.createQuoteRequest(actor.sub, input);
    const state = await this.state.getState(actor);
    return { quote, state };
  }

  async acceptOffer(actor: AuthUser, quoteId: string, offerId: string) {
    const status = await this.repo.findQuoteStatus(quoteId);
    if (status && status !== 'open') {
      throw new ConflictError(`Quote request is already ${status}.`);
    }
    const booking = await this.repo.acceptOffer(
      quoteId,
      offerId,
      actor.sub,
      actor.role === 'admin'
    );
    if (!booking) throw new NotFoundError('Quote or offer not found');
    const state = await this.state.getState(actor);
    return { booking, state };
  }

  async submitPartnerOffer(
    actor: AuthUser,
    quoteId: string,
    input: {
      technicianId: string;
      estimatedPrice: number;
      etaText: string;
      note: string;
    }
  ) {
    if (actor.role !== 'admin') {
      const tech = await this.repo.findTechnicianById(input.technicianId);
      if (!tech) throw new NotFoundError('Technician not found');
      const actorDigits = actor.phone.replace(/\D/g, '').slice(-10);
      const techDigits = String(tech.phone ?? '').replace(/\D/g, '').slice(-10);
      if (!actorDigits || actorDigits !== techDigits) {
        throw new ForbiddenError('Not authorized to submit quotes for this technician.');
      }
      if (String(tech.kyc_status) !== 'approved') {
        throw new ForbiddenError('Technician KYC must be approved before submitting quotes.');
      }
    }
    const offer = await this.repo.submitPartnerOffer(quoteId, input);
    if (!offer) throw new NotFoundError('Open quote or technician not found');
    const state = await this.state.getState(actor);
    return { offer, state };
  }
}

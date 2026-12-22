import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors.js';
import type { AuthUser } from '../../utils/security.js';
import type { AuditService } from '../audit/audit.service.js';
import type { StateService } from '../state/state.service.js';
import type { BookingRecord, BookingsRepository } from './bookings.repository.js';

export class BookingsService {
  constructor(
    private readonly repo: BookingsRepository,
    private readonly audit: AuditService,
    private readonly state: StateService
  ) {}

  async createBooking(
    actor: AuthUser,
    input: {
      serviceId: string;
      technicianId: string;
      dateLabel: string;
      timeSlot: string;
      address: string;
      notes?: string;
    },
    idempotencyKey?: string
  ): Promise<{ booking: BookingRecord; state: Record<string, unknown> }> {
    if (idempotencyKey) {
      const cached = await this.repo.findIdempotentResponse(idempotencyKey, actor.sub);
      if (cached) {
        const state = await this.state.getState(actor);
        return { booking: cached, state };
      }
    }

    const conflict = await this.repo.hasActiveSlotConflict(
      input.technicianId,
      input.dateLabel,
      input.timeSlot
    );
    if (conflict) {
      throw new ConflictError(
        'This technician is already booked for that slot. Please choose another time slot or technician.'
      );
    }

    let booking: BookingRecord;
    try {
      booking = await this.repo.create(actor.sub, input, idempotencyKey);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === '23505') {
        throw new ConflictError(
          'This technician is already booked for that slot. Please choose another time slot or technician.'
        );
      }
      throw err;
    }
    await this.audit.log(actor.phone, actor.role, 'BOOKING_CREATED', booking.id);
    const state = await this.state.getState(actor);
    return { booking, state };
  }

  async advanceBooking(
    actor: AuthUser,
    id: string
  ): Promise<{ booking: BookingRecord; state: Record<string, unknown> }> {
    const existing = await this.repo.findById(id);
    if (!existing) throw new NotFoundError('Booking not found');
    if (actor.role !== 'admin') {
      const actorDigits = actor.phone.replace(/\D/g, '').slice(-10);
      const techDigits = String(existing.technician_phone ?? '').replace(/\D/g, '').slice(-10);
      if (!actorDigits || actorDigits !== techDigits) {
        throw new ForbiddenError('Only the assigned technician or admin can advance this booking.');
      }
    }
    const updated = await this.repo.advanceStatus(id);
    if (!updated) throw new NotFoundError('Booking not found');
    await this.audit.log(actor.phone, actor.role, 'BOOKING_ADVANCED', id, updated.status);
    const state = await this.state.getState(actor);
    return { booking: updated, state };
  }

  async cancelBooking(
    actor: AuthUser,
    id: string
  ): Promise<{ booking: BookingRecord; state: Record<string, unknown> }> {
    const updated = await this.repo.cancel(
      id,
      actor.sub,
      actor.role === 'admin',
      actor.phone
    );
    if (!updated) {
      throw new BadRequestError('Booking not found or cannot be cancelled at this stage');
    }
    await this.audit.log(actor.phone, actor.role, 'BOOKING_CANCELLED', id);
    const state = await this.state.getState(actor);
    return { booking: updated, state };
  }

  async reviewBooking(
    actor: AuthUser,
    id: string,
    rating: number,
    comment?: string
  ): Promise<{ booking: BookingRecord; state: Record<string, unknown> }> {
    const updated = await this.repo.review(id, rating, comment, actor.sub, actor.role === 'admin');
    if (!updated) throw new NotFoundError('Booking not found');
    const state = await this.state.getState(actor);
    return { booking: updated, state };
  }

  async repeatBooking(
    actor: AuthUser,
    id: string
  ): Promise<{ booking: BookingRecord; state: Record<string, unknown> }> {
    const repeated = await this.repo.repeat(id, actor.sub, actor.role === 'admin');
    if (!repeated) throw new NotFoundError('Booking not found');
    const state = await this.state.getState(actor);
    return { booking: repeated, state };
  }

  async claimWarranty(
    actor: AuthUser,
    id: string
  ): Promise<{ booking: BookingRecord; state: Record<string, unknown> }> {
    const claim = await this.repo.claimWarranty(id, actor.sub, actor.role === 'admin');
    if (!claim) throw new NotFoundError('Booking not found');
    await this.audit.log(actor.phone, actor.role, 'WARRANTY_CLAIMED', claim.id);
    const state = await this.state.getState(actor);
    return { booking: claim, state };
  }
}

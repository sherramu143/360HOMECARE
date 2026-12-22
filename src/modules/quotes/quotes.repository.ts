import type { DbClient } from '../../config/database.js';
import { SERVICES_CATALOG, TECHNICIANS_CATALOG } from '../../db/catalog.js';
import { mapBookingRow, type BookingRecord } from '../bookings/bookings.repository.js';

export interface QuoteOfferRecord {
  id: string;
  technicianId: string;
  technicianName: string;
  technicianArea: string;
  rating: number;
  jobsCompleted: number;
  estimatedPrice: number;
  warrantyDays: number;
  etaText: string;
  note: string;
}

export interface QuoteRequestRecord {
  id: string;
  serviceId: string;
  serviceTitle: string;
  categoryId: string;
  createdAt: string;
  preferredSlot: string;
  address: string;
  status: string;
  offers: QuoteOfferRecord[];
}

export class QuotesRepository {
  constructor(private readonly db: DbClient) {}

  async createQuoteRequest(
    userId: string,
    input: {
      serviceId: string;
      preferredSlot: string;
      address: string;
    }
  ): Promise<QuoteRequestRecord> {
    const service =
      SERVICES_CATALOG.find((s) => s.id === input.serviceId) ?? SERVICES_CATALOG[0];
    const matching = TECHNICIANS_CATALOG.filter((t) =>
      t.specialty.includes(service.categoryId)
    );
    const pool = matching.length > 0 ? matching : TECHNICIANS_CATALOG.slice(0, 2);
    const quoteId = `QT-${Math.floor(910 + Math.random() * 89)}`;

    return this.db.withTransaction(async (tx) => {
      await tx.query(
        `INSERT INTO quote_requests (id, user_id, service_id, service_title, category_id, created_at_label, preferred_slot, address, status)
         VALUES ($1,$2,$3,$4,$5,'Just now',$6,$7,'open')`,
        [quoteId, userId, service.id, service.title, service.categoryId, input.preferredSlot, input.address.trim()]
      );

      const offers: QuoteOfferRecord[] = [];
      for (let idx = 0; idx < Math.min(3, pool.length); idx++) {
        const tech = pool[idx];
        const offerId = `of-${Date.now()}-${idx}`;
        const estimatedPrice =
          Math.round((service.price * tech.baseQuoteMultiplier) / 10) * 10;
        const area = `${tech.area} (${tech.distanceKm} km)`;
        const etaText = `Can arrive in ~${tech.responseMins} mins`;
        const note = `Verified ${tech.area} technician · ${tech.warrantyDays}-day workmanship warranty.`;

        await tx.query(
          `INSERT INTO quote_offers (
            id, quote_id, technician_id, technician_name, technician_area,
            rating, jobs_completed, estimated_price, warranty_days, eta_text, note
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [
            offerId,
            quoteId,
            tech.id,
            tech.name,
            area,
            tech.rating,
            tech.jobsCompleted,
            estimatedPrice,
            tech.warrantyDays,
            etaText,
            note,
          ]
        );

        offers.push({
          id: offerId,
          technicianId: tech.id,
          technicianName: tech.name,
          technicianArea: area,
          rating: tech.rating,
          jobsCompleted: tech.jobsCompleted,
          estimatedPrice,
          warrantyDays: tech.warrantyDays,
          etaText,
          note,
        });
      }

      return {
        id: quoteId,
        serviceId: service.id,
        serviceTitle: service.title,
        categoryId: service.categoryId,
        createdAt: 'Just now',
        preferredSlot: input.preferredSlot,
        address: input.address.trim(),
        status: 'open',
        offers,
      };
    });
  }

  async acceptOffer(
    quoteId: string,
    offerId: string,
    userId: string,
    isAdmin: boolean
  ): Promise<BookingRecord | null> {
    const { rows: quoteRows } = isAdmin
      ? await this.db.query('SELECT * FROM quote_requests WHERE id = $1', [quoteId])
      : await this.db.query('SELECT * FROM quote_requests WHERE id = $1 AND user_id = $2', [
          quoteId,
          userId,
        ]);
    const { rows: offerRows } = await this.db.query(
      'SELECT * FROM quote_offers WHERE id = $1 AND quote_id = $2',
      [offerId, quoteId]
    );
    const quote = quoteRows[0];
    const offer = offerRows[0];
    if (!quote || !offer) return null;

    const tech = TECHNICIANS_CATALOG.find((t) => t.id === offer.technician_id);
    const bookingId = `BK-${Math.floor(36100 + Math.random() * 899)}`;

    return this.db.withTransaction(async (tx) => {
      const lockRes = await tx.query(
        `UPDATE quote_requests SET status = 'accepted'
         WHERE id = $1 AND status = 'open'
         RETURNING id`,
        [quoteId]
      );
      if (lockRes.rows.length === 0) {
        return null;
      }
      const { rows } = await tx.query(
        `INSERT INTO bookings (
          id, user_id, service_id, service_title, category_id, technician_id, technician_name,
          technician_phone, date_label, time_slot, address, price, discount_applied,
          warranty_days, status, booking_type, notes
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'Scheduled',$9,$10,$11,0,$12,'assigned','quote',$13)
        RETURNING *`,
        [
          bookingId,
          quote.user_id ?? userId,
          quote.service_id,
          quote.service_title,
          quote.category_id,
          offer.technician_id,
          offer.technician_name,
          tech?.phone ?? '+91 98482 33410',
          quote.preferred_slot,
          quote.address,
          Number(offer.estimated_price),
          Number(offer.warranty_days),
          `Accepted quote ${quoteId} from ${String(offer.technician_name)}`,
        ]
      );
      await tx.query(
        `INSERT INTO notification_outbox (id, event_type, recipient_user_id, recipient_phone, payload_json)
         VALUES ($1, 'QUOTE_ACCEPTED', $2, $3, $4)`,
        [
          `out-${Date.now()}-${Math.floor(Math.random() * 999)}`,
          String(quote.user_id ?? userId),
          tech?.phone ?? null,
          JSON.stringify({ quoteId, offerId, bookingId }),
        ]
      );
      return mapBookingRow(rows[0]);
    });
  }

  async findQuoteStatus(quoteId: string): Promise<string | null> {
    const { rows } = await this.db.query<{ status: string }>(
      'SELECT status FROM quote_requests WHERE id = $1',
      [quoteId]
    );
    return rows[0]?.status ?? null;
  }

  async findTechnicianById(technicianId: string): Promise<Record<string, unknown> | null> {
    const { rows } = await this.db.query('SELECT * FROM technicians WHERE id = $1', [
      technicianId,
    ]);
    return rows[0] ?? null;
  }

  async submitPartnerOffer(
    quoteId: string,
    input: {
      technicianId: string;
      estimatedPrice: number;
      etaText: string;
      note: string;
    }
  ): Promise<QuoteOfferRecord | null> {
    const { rows: quoteRows } = await this.db.query(
      `SELECT id FROM quote_requests WHERE id = $1 AND status = 'open'`,
      [quoteId]
    );
    const { rows: techRows } = await this.db.query(
      'SELECT * FROM technicians WHERE id = $1',
      [input.technicianId]
    );
    const quote = quoteRows[0];
    const tech = techRows[0];
    if (!quote || !tech) return null;

    const offerId = `of-${Date.now()}`;
    const areaLabel = `${String(tech.area)} (${Number(tech.distance_km)} km)`;

    await this.db.query(
      `INSERT INTO quote_offers (
        id, quote_id, technician_id, technician_name, technician_area,
        rating, jobs_completed, estimated_price, warranty_days, eta_text, note
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        offerId,
        quoteId,
        tech.id,
        tech.name,
        areaLabel,
        Number(tech.rating),
        Number(tech.jobs_completed),
        input.estimatedPrice,
        Number(tech.warranty_days),
        input.etaText.trim(),
        input.note.trim(),
      ]
    );

    return {
      id: offerId,
      technicianId: String(tech.id),
      technicianName: String(tech.name),
      technicianArea: areaLabel,
      rating: Number(tech.rating),
      jobsCompleted: Number(tech.jobs_completed),
      estimatedPrice: input.estimatedPrice,
      warrantyDays: Number(tech.warranty_days),
      etaText: input.etaText.trim(),
      note: input.note.trim(),
    };
  }
}

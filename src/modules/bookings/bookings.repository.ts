import type { DbClient } from '../../config/database.js';
import { PLAN_DISCOUNTS, SERVICES_CATALOG, TECHNICIANS_CATALOG } from '../../db/catalog.js';

export interface BookingRecord {
  id: string;
  serviceId: string;
  serviceTitle: string;
  categoryId: string;
  technicianId: string;
  technicianName: string;
  technicianPhone: string;
  dateLabel: string;
  timeSlot: string;
  address: string;
  price: number;
  discountApplied: number;
  warrantyDays: number;
  status: string;
  bookingType: string;
  notes?: string;
  rating?: number;
  reviewComment?: string;
}

export function mapBookingRow(row: Record<string, unknown>): BookingRecord {
  return {
    id: String(row.id),
    serviceId: String(row.service_id),
    serviceTitle: String(row.service_title),
    categoryId: String(row.category_id),
    technicianId: String(row.technician_id),
    technicianName: String(row.technician_name),
    technicianPhone: String(row.technician_phone),
    dateLabel: String(row.date_label),
    timeSlot: String(row.time_slot),
    address: String(row.address),
    price: Number(row.price),
    discountApplied: Number(row.discount_applied || 0),
    warrantyDays: Number(row.warranty_days),
    status: String(row.status),
    bookingType: String(row.booking_type),
    notes: (row.notes as string | null) ?? undefined,
    rating: row.rating !== null && row.rating !== undefined ? Number(row.rating) : undefined,
    reviewComment: (row.review_comment as string | null) ?? undefined,
  };
}

export class BookingsRepository {
  constructor(private readonly db: DbClient) {}

  async hasActiveSlotConflict(
    technicianId: string,
    dateLabel: string,
    timeSlot: string
  ): Promise<boolean> {
    const { rows } = await this.db.query(
      `SELECT id FROM bookings
       WHERE technician_id = $1 AND date_label = $2 AND time_slot = $3
         AND status NOT IN ('cancelled', 'completed')
       LIMIT 1`,
      [technicianId, dateLabel, timeSlot]
    );
    return rows.length > 0;
  }

  async findById(id: string): Promise<Record<string, unknown> | null> {
    const { rows } = await this.db.query('SELECT * FROM bookings WHERE id = $1', [id]);
    return rows[0] ?? null;
  }

  async findIdempotentResponse(
    idempotencyKey: string,
    userId: string
  ): Promise<BookingRecord | null> {
    const { rows } = await this.db.query<{ response_json: string }>(
      `SELECT response_json FROM idempotency_keys
       WHERE idempotency_key = $1 AND user_id = $2 AND scope = 'create_booking'`,
      [idempotencyKey, userId]
    );
    if (!rows[0]) return null;
    try {
      return JSON.parse(rows[0].response_json) as BookingRecord;
    } catch {
      return null;
    }
  }

  async create(
    userId: string,
    input: {
      serviceId: string;
      technicianId: string;
      dateLabel: string;
      timeSlot: string;
      address: string;
      notes?: string;
    },
    idempotencyKey?: string
  ): Promise<BookingRecord> {
    const { rows: hhRows } = await this.db.query<{ active_plan_id: string | null }>(
      'SELECT active_plan_id FROM user_profiles WHERE user_id = $1',
      [userId]
    );
    const activePlanId = hhRows[0]?.active_plan_id ?? null;

    const service =
      SERVICES_CATALOG.find((s) => s.id === input.serviceId) ?? SERVICES_CATALOG[0];

    const { rows: techRows } = await this.db.query(
      'SELECT * FROM technicians WHERE id = $1',
      [input.technicianId]
    );
    const dbTech = techRows[0];
    const fallbackTech =
      TECHNICIANS_CATALOG.find((t) => t.id === input.technicianId) ?? TECHNICIANS_CATALOG[0];

    const tech = dbTech
      ? {
          id: String(dbTech.id),
          name: String(dbTech.name),
          phone: String(dbTech.phone),
          warrantyDays: Number(dbTech.warranty_days),
        }
      : fallbackTech;

    const discountPercent = activePlanId ? (PLAN_DISCOUNTS[activePlanId] ?? 0) : 0;
    const discountAmount = Math.round((service.price * discountPercent) / 100);
    const finalPrice = Math.max(0, service.price - discountAmount);
    const id = `BK-${Math.floor(36100 + Math.random() * 899)}`;

    return this.db.withTransaction(async (tx) => {
      const { rows } = await tx.query(
        `INSERT INTO bookings (
          id, user_id, service_id, service_title, category_id, technician_id, technician_name,
          technician_phone, date_label, time_slot, address, price, discount_applied,
          warranty_days, status, booking_type, notes
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'confirmed','instant',$15)
        RETURNING *`,
        [
          id,
          userId,
          service.id,
          service.title,
          service.categoryId,
          tech.id,
          tech.name,
          tech.phone,
          input.dateLabel,
          input.timeSlot,
          input.address.trim(),
          finalPrice,
          discountAmount,
          tech.warrantyDays,
          input.notes?.trim() || null,
        ]
      );
      const record = mapBookingRow(rows[0]);

      await tx.query(
        `INSERT INTO booking_status_history (id, booking_id, from_status, to_status, actor_id, actor_role)
         VALUES ($1,$2,NULL,'confirmed',$3,'customer')`,
        [`bsh-${Date.now()}-${Math.floor(Math.random() * 999)}`, id, userId]
      );
      await tx.query(
        `INSERT INTO notification_outbox (id, event_type, recipient_phone, payload_json)
         VALUES ($1,'BOOKING_CREATED',$2,$3)`,
        [
          `out-${Date.now()}-${Math.floor(Math.random() * 999)}`,
          tech.phone,
          JSON.stringify({ bookingId: id, technicianId: tech.id, serviceTitle: service.title }),
        ]
      );
      if (idempotencyKey) {
        await tx.query(
          `INSERT INTO idempotency_keys (idempotency_key, user_id, scope, response_json)
           VALUES ($1,$2,'create_booking',$3)
           ON CONFLICT (idempotency_key) DO NOTHING`,
          [idempotencyKey, userId, JSON.stringify(record)]
        );
      }
      return record;
    });
  }

  async advanceStatus(id: string): Promise<BookingRecord | null> {
    const row = await this.findById(id);
    if (!row) return null;

    const flow = ['confirmed', 'assigned', 'on_the_way', 'completed'];
    const idx = flow.indexOf(String(row.status));
    if (idx === -1 || idx === flow.length - 1) return mapBookingRow(row);

    const nextStatus = flow[idx + 1];

    return this.db.withTransaction(async (tx) => {
      const prevStatus = String(row.status);
      const { rows } = await tx.query(
        'UPDATE bookings SET status = $1 WHERE id = $2 RETURNING *',
        [nextStatus, id]
      );
      await tx.query(
        `INSERT INTO booking_status_history (id, booking_id, from_status, to_status)
         VALUES ($1,$2,$3,$4)`,
        [`bsh-${Date.now()}-${Math.floor(Math.random() * 999)}`, id, prevStatus, nextStatus]
      );
      await tx.query(
        `INSERT INTO notification_outbox (id, event_type, recipient_user_id, payload_json)
         VALUES ($1,$2,$3,$4)`,
        [
          `out-${Date.now()}-${Math.floor(Math.random() * 999)}`,
          `BOOKING_${nextStatus.toUpperCase()}`,
          row.user_id ? String(row.user_id) : null,
          JSON.stringify({ bookingId: id, fromStatus: prevStatus, toStatus: nextStatus }),
        ]
      );

      if (nextStatus === 'completed') {
        await tx.query(
          `UPDATE technicians SET jobs_completed = jobs_completed + 1 WHERE id = $1`,
          [String(row.technician_id)]
        );

        const jobPrice = Number(row.price);
        if (jobPrice > 0) {
          await tx.query(
            `INSERT INTO partner_ledger (id, partner_id, booking_or_order_id, entry_type, amount, note)
             VALUES ($1,$2,$3,'earning',$4,$5)
             ON CONFLICT (id) DO NOTHING`,
            [
              `earn-${id}`,
              String(row.technician_id),
              id,
              jobPrice,
              String(row.service_title),
            ]
          );
        }

        const { rows: appRows } = await tx.query<{ id: string }>(
          'SELECT id FROM appliances WHERE category_id = $1 ORDER BY created_at DESC LIMIT 1',
          [String(row.category_id)]
        );
        const matchingApp = appRows[0];
        if (matchingApp) {
          await tx.query(
            `INSERT INTO appliance_history (id, appliance_id, date, service_title, technician_name, cost, notes)
             VALUES ($1,$2,$3,$4,$5,$6,$7)
             ON CONFLICT (id) DO NOTHING`,
            [
              `log-${id}`,
              matchingApp.id,
              String(row.date_label),
              String(row.service_title),
              String(row.technician_name),
              Number(row.price),
              (row.notes as string | null) || 'Completed via Nearby360',
            ]
          );
          await tx.query(
            `UPDATE appliances
             SET next_service_due = 'Next due in 180 days', reminder_days_left = 180
             WHERE id = $1`,
            [matchingApp.id]
          );
        }
      }

      return mapBookingRow(rows[0]);
    });
  }

  async cancel(
    id: string,
    userId: string,
    isAdmin: boolean,
    actorPhone?: string
  ): Promise<BookingRecord | null> {
    const row = await this.findById(id);
    if (!row) return null;
    const actorDigits = (actorPhone ?? '').replace(/\D/g, '').slice(-10);
    const techDigits = String(row.technician_phone ?? '').replace(/\D/g, '').slice(-10);
    const isAssignedPartner =
      actorDigits.length === 10 && techDigits.length === 10 && actorDigits === techDigits;
    if (!isAdmin && row.user_id !== userId && !isAssignedPartner) return null;
    if (row.status !== 'confirmed' && row.status !== 'assigned') return null;

    const { rows } = await this.db.query(
      `UPDATE bookings SET status = 'cancelled' WHERE id = $1 RETURNING *`,
      [id]
    );
    return mapBookingRow(rows[0]);
  }

  async review(
    id: string,
    rating: number,
    comment: string | undefined,
    userId: string,
    isAdmin: boolean
  ): Promise<BookingRecord | null> {
    const { rows } = isAdmin
      ? await this.db.query(
          `UPDATE bookings SET rating = $1, review_comment = $2 WHERE id = $3 RETURNING *`,
          [rating, comment?.trim() || null, id]
        )
      : await this.db.query(
          `UPDATE bookings SET rating = $1, review_comment = $2 WHERE id = $3 AND user_id = $4 RETURNING *`,
          [rating, comment?.trim() || null, id, userId]
        );
    return rows[0] ? mapBookingRow(rows[0]) : null;
  }

  async repeat(id: string, userId: string, isAdmin: boolean): Promise<BookingRecord | null> {
    const row = await this.findById(id);
    if (!row) return null;
    if (!isAdmin && row.user_id !== userId) return null;

    const newId = `BK-${Math.floor(36100 + Math.random() * 899)}`;
    const { rows } = await this.db.query(
      `INSERT INTO bookings (
        id, user_id, service_id, service_title, category_id, technician_id, technician_name,
        technician_phone, date_label, time_slot, address, price, discount_applied,
        warranty_days, status, booking_type, notes
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'Tomorrow','10:00 AM – 11:00 AM',$9,$10,0,$11,'confirmed','instant',$12)
      RETURNING *`,
      [
        newId,
        row.user_id ?? userId,
        row.service_id,
        row.service_title,
        row.category_id,
        row.technician_id,
        row.technician_name,
        row.technician_phone,
        row.address,
        Number(row.price),
        Number(row.warranty_days),
        `Repeat booking of ${id}`,
      ]
    );
    return mapBookingRow(rows[0]);
  }

  async claimWarranty(id: string, userId: string, isAdmin: boolean): Promise<BookingRecord | null> {
    const row = await this.findById(id);
    if (!row) return null;
    if (!isAdmin && row.user_id !== userId) return null;

    const newId = `WC-${Math.floor(1000 + Math.random() * 8999)}`;
    const { rows } = await this.db.query(
      `INSERT INTO bookings (
        id, user_id, service_id, service_title, category_id, technician_id, technician_name,
        technician_phone, date_label, time_slot, address, price, discount_applied,
        warranty_days, status, booking_type, notes
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'Priority · Tomorrow','9:00 AM – 10:30 AM',$9,0,$10,$11,'assigned','warranty',$12)
      RETURNING *`,
      [
        newId,
        row.user_id ?? userId,
        row.service_id,
        `Warranty Revisit: ${String(row.service_title)}`,
        row.category_id,
        row.technician_id,
        row.technician_name,
        row.technician_phone,
        row.address,
        Number(row.price),
        Number(row.warranty_days),
        `Free ${Number(row.warranty_days)}-day warranty revisit for ${id}`,
      ]
    );
    return mapBookingRow(rows[0]);
  }
}

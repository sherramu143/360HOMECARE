import type { DbClient } from '../../config/database.js';
import { resetSeedData } from '../../db/seed.js';
import type { AuthUser } from '../../utils/security.js';

export interface HouseholdProfileUpdate {
  name?: string;
  phone?: string;
  email?: string;
  savedAddress?: string;
  locality?: string;
}

export interface UserAddress {
  id: string;
  userId: string;
  label: string;
  locality: string;
  fullAddress: string;
  isDefault: boolean;
}

function formatDisplayPhone(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '').slice(-10);
  if (digits.length === 10) {
    return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  return rawPhone;
}

export class StateRepository {
  constructor(private readonly db: DbClient) {}

  private async ensureUserProfile(userId: string, phone: string): Promise<Record<string, unknown>> {
    const existing = await this.db.query(
      'SELECT * FROM user_profiles WHERE user_id = $1',
      [userId]
    );
    if (existing.rows[0]) return existing.rows[0];

    const formatted = formatDisplayPhone(phone);
    const inserted = await this.db.query(
      `INSERT INTO user_profiles (user_id, name, phone, email, locality, saved_address, active_plan_id)
       VALUES ($1, '', $2, '', '', '', NULL)
       ON CONFLICT (user_id) DO NOTHING
       RETURNING *`,
      [userId, formatted]
    );
    if (inserted.rows[0]) return inserted.rows[0];

    const fallback = await this.db.query(
      'SELECT * FROM user_profiles WHERE user_id = $1',
      [userId]
    );
    return (
      fallback.rows[0] ?? {
        user_id: userId,
        name: '',
        phone: formatted,
        email: '',
        locality: '',
        saved_address: '',
        active_plan_id: null,
      }
    );
  }

  async getState(actor: AuthUser): Promise<Record<string, unknown>> {
    const h = await this.ensureUserProfile(actor.sub, actor.phone);

    const [
      appliancesRes,
      historyRes,
      bookingsRes,
      quotesRes,
      offersRes,
      techsRes,
      pendingCountRes,
    ] = await Promise.all([
      actor.role === 'admin'
        ? this.db.query('SELECT * FROM appliances ORDER BY created_at DESC')
        : this.db.query(
            'SELECT * FROM appliances WHERE user_id = $1 ORDER BY created_at DESC',
            [actor.sub]
          ),
      this.db.query('SELECT * FROM appliance_history ORDER BY created_at DESC'),
      actor.role === 'admin'
        ? this.db.query('SELECT * FROM bookings ORDER BY created_at DESC')
        : actor.role === 'partner'
          ? this.db.query('SELECT * FROM bookings ORDER BY created_at DESC')
          : this.db.query(
              'SELECT * FROM bookings WHERE user_id = $1 ORDER BY created_at DESC',
              [actor.sub]
            ),
      actor.role === 'customer'
        ? this.db.query(
            'SELECT * FROM quote_requests WHERE user_id = $1 ORDER BY created_at DESC',
            [actor.sub]
          )
        : this.db.query('SELECT * FROM quote_requests ORDER BY created_at DESC'),
      this.db.query('SELECT * FROM quote_offers'),
      this.db.query(
        `SELECT * FROM technicians WHERE kyc_status = 'approved' ORDER BY created_at DESC`
      ),
      this.db.query<{ c: string }>(
        `SELECT COUNT(*)::text AS c FROM technicians WHERE kyc_status = 'pending'`
      ),
    ]);

    let filteredBookingRows = bookingsRes.rows;
    if (actor.role === 'partner') {
      const digits = actor.phone.replace(/\D/g, '').slice(-10);
      const myTechRes = await this.db.query<{ id: string; phone: string }>(
        'SELECT id, phone FROM technicians'
      );
      const myTechIds = myTechRes.rows
        .filter((t) => String(t.phone ?? '').replace(/\D/g, '').slice(-10) === digits)
        .map((t) => String(t.id));
      filteredBookingRows = bookingsRes.rows.filter(
        (b) => b.user_id === actor.sub || myTechIds.includes(String(b.technician_id))
      );
    }

    const appliances = appliancesRes.rows.map((a) => ({
      id: String(a.id),
      name: String(a.name),
      brand: String(a.brand),
      model: String(a.model),
      categoryId: String(a.category_id),
      purchaseDate: String(a.purchase_date),
      warrantyExpiry: String(a.warranty_expiry),
      warrantyStatus: String(a.warranty_status),
      nextServiceDue: String(a.next_service_due),
      reminderDaysLeft: Number(a.reminder_days_left),
      recommendedServiceId: String(a.recommended_service_id),
      serialNumber: String(a.serial_number),
      history: historyRes.rows
        .filter((hr) => hr.appliance_id === a.id)
        .map((hr) => ({
          id: String(hr.id),
          date: String(hr.date),
          serviceTitle: String(hr.service_title),
          technicianName: String(hr.technician_name),
          cost: Number(hr.cost),
          notes: String(hr.notes),
        })),
    }));

    const bookings = filteredBookingRows.map((row) => ({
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
    }));

    const quoteRequests = quotesRes.rows.map((q) => ({
      id: String(q.id),
      serviceId: String(q.service_id),
      serviceTitle: String(q.service_title),
      categoryId: String(q.category_id),
      createdAt: String(q.created_at_label),
      preferredSlot: String(q.preferred_slot),
      address: String(q.address),
      customerBudget:
        q.customer_budget !== null && q.customer_budget !== undefined
          ? Number(q.customer_budget)
          : undefined,
      requoteCount: Number(q.requote_count ?? 0),
      maxRequotes: 2,
      customerNote: (q.customer_note as string | null) || undefined,
      status: String(q.status),
      offers: offersRes.rows
        .filter((o) => o.quote_id === q.id)
        .map((o) => ({
          id: String(o.id),
          technicianId: String(o.technician_id),
          technicianName: String(o.technician_name),
          technicianArea: String(o.technician_area),
          rating: Number(o.rating),
          jobsCompleted: Number(o.jobs_completed),
          estimatedPrice: Number(o.estimated_price),
          warrantyDays: Number(o.warranty_days),
          etaText: String(o.eta_text),
          note: String(o.note),
        })),
    }));

    // Public customer projection — never leaks idProofMasked or govIdDocUri
    const technicians = techsRes.rows.map((t) => ({
      id: String(t.id),
      name: String(t.name),
      phone: String(t.phone),
      specialty: JSON.parse(String(t.specialty_json)) as string[],
      area: String(t.area),
      distanceKm: Number(t.distance_km),
      rating: Number(t.rating),
      jobsCompleted: Number(t.jobs_completed),
      experienceYears: Number(t.experience_years),
      verified: Boolean(t.verified),
      kycStatus: String(t.kyc_status || 'approved'),
      responseMins: Number(t.response_mins),
      baseQuoteMultiplier: Number(t.base_quote_multiplier),
      warrantyDays: Number(t.warranty_days),
      languages: JSON.parse(String(t.languages_json)) as string[],
      badge: String(t.badge),
      photoUri: (t.photo_uri as string) || undefined,
    }));

    return {
      locality: String(h.locality ?? ''),
      savedAddress: String(h.saved_address ?? ''),
      activePlanId: (h.active_plan_id as string | null) ?? null,
      profile: {
        name: String(h.name ?? ''),
        phone: String(h.phone ?? formatDisplayPhone(actor.phone)),
        email: String(h.email ?? ''),
      },
      appliances,
      bookings,
      quoteRequests,
      technicians,
      pendingPartnersCount: Number(pendingCountRes.rows[0]?.c ?? 0),
    };
  }

  async updateProfile(actor: AuthUser, input: HouseholdProfileUpdate): Promise<void> {
    const current = await this.ensureUserProfile(actor.sub, actor.phone);
    const nextName = input.name ?? String(current.name ?? '');
    const nextPhone = input.phone ?? String(current.phone ?? formatDisplayPhone(actor.phone));
    const nextEmail = input.email ?? String(current.email ?? '');
    const nextAddress = input.savedAddress ?? String(current.saved_address ?? '');
    const nextLocality = input.locality ?? String(current.locality ?? '');

    await this.db.query(
      `UPDATE user_profiles
       SET name = $1, phone = $2, email = $3, saved_address = $4, locality = $5, updated_at = NOW()
       WHERE user_id = $6`,
      [nextName, nextPhone, nextEmail, nextAddress, nextLocality, actor.sub]
    );

    await this.db.query(
      `UPDATE users SET name = $1, email = $2 WHERE id = $3`,
      [nextName || null, nextEmail || null, actor.sub]
    );
  }

  async subscribePlan(actor: AuthUser, planId: string | null): Promise<void> {
    await this.ensureUserProfile(actor.sub, actor.phone);
    await this.db.query(
      'UPDATE user_profiles SET active_plan_id = $1, updated_at = NOW() WHERE user_id = $2',
      [planId, actor.sub]
    );
  }

  async listAddresses(userId: string): Promise<UserAddress[]> {
    const { rows } = await this.db.query(
      'SELECT * FROM user_addresses WHERE user_id = $1 ORDER BY is_default DESC, created_at DESC',
      [userId]
    );
    return rows.map((r) => ({
      id: String(r.id),
      userId: String(r.user_id),
      label: String(r.label),
      locality: String(r.locality),
      fullAddress: String(r.full_address),
      isDefault: Boolean(r.is_default),
    }));
  }

  async addAddress(input: {
    userId: string;
    label: string;
    locality: string;
    fullAddress: string;
    isDefault: boolean;
  }): Promise<UserAddress> {
    const id = `addr-${Date.now()}-${Math.floor(Math.random() * 999)}`;
    return this.db.withTransaction(async (tx) => {
      if (input.isDefault) {
        await tx.query('UPDATE user_addresses SET is_default = FALSE WHERE user_id = $1', [
          input.userId,
        ]);
      }
      await tx.query(
        `INSERT INTO user_addresses (id, user_id, label, locality, full_address, is_default)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [id, input.userId, input.label, input.locality, input.fullAddress, input.isDefault]
      );
      return {
        id,
        userId: input.userId,
        label: input.label,
        locality: input.locality,
        fullAddress: input.fullAddress,
        isDefault: input.isDefault,
      };
    });
  }

  async deleteAddress(id: string, userId: string): Promise<boolean> {
    const res = await this.db.query(
      'DELETE FROM user_addresses WHERE id = $1 AND user_id = $2',
      [id, userId]
    );
    return (res.rowCount ?? 0) > 0;
  }

  async reset(): Promise<void> {
    await resetSeedData(this.db);
  }
}

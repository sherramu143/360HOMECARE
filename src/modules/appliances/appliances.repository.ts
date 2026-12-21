import type { DbClient } from '../../config/database.js';
import { SERVICES_CATALOG } from '../../db/catalog.js';

function computeWarrantyStatus(expiry: string): 'active' | 'expiring_soon' | 'expired' {
  const parsed = Date.parse(expiry);
  if (Number.isNaN(parsed)) return 'active';
  const diffDays = Math.ceil((parsed - Date.now()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return 'expired';
  if (diffDays <= 45) return 'expiring_soon';
  return 'active';
}

export class AppliancesRepository {
  constructor(private readonly db: DbClient) {}

  async add(
    userId: string,
    input: {
      name: string;
      brand: string;
      model: string;
      categoryId: string;
      warrantyExpiry: string;
      serialNumber: string;
    }
  ) {
    const rec =
      SERVICES_CATALOG.find((s) => s.categoryId === input.categoryId) ?? SERVICES_CATALOG[0];
    const id = `app-${Date.now()}`;
    const expiry = input.warrantyExpiry.trim() || '15 Dec 2028';
    const warrantyStatus = computeWarrantyStatus(expiry);
    const model = input.model.trim() || 'Standard Model';
    const serialNumber = input.serialNumber.trim() || 'HC360-REG';

    await this.db.query(
      `INSERT INTO appliances (
        id, user_id, name, brand, model, category_id, purchase_date, warranty_expiry,
        warranty_status, next_service_due, reminder_days_left, recommended_service_id, serial_number
      ) VALUES ($1,$2,$3,$4,$5,$6,'Added today',$7,$8,'Due in 90 days',90,$9,$10)`,
      [
        id,
        userId,
        input.name.trim(),
        input.brand.trim(),
        model,
        input.categoryId,
        expiry,
        warrantyStatus,
        rec.id,
        serialNumber,
      ]
    );

    return {
      id,
      name: input.name.trim(),
      brand: input.brand.trim(),
      model,
      categoryId: input.categoryId,
      purchaseDate: 'Added today',
      warrantyExpiry: expiry,
      warrantyStatus,
      nextServiceDue: 'Due in 90 days',
      reminderDaysLeft: 90,
      recommendedServiceId: rec.id,
      serialNumber,
      history: [],
    };
  }

  async delete(id: string, userId: string, isAdmin: boolean): Promise<boolean> {
    const res = isAdmin
      ? await this.db.query('DELETE FROM appliances WHERE id = $1', [id])
      : await this.db.query('DELETE FROM appliances WHERE id = $1 AND user_id = $2', [
          id,
          userId,
        ]);
    return (res.rowCount ?? 0) > 0;
  }
}

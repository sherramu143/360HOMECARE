import type { DbClient } from '../../config/database.js';

export interface LocalBusiness {
  id: string;
  name: string;
  category: string;
  area: string;
  distanceKm: number;
  rating: number;
  reviewsCount: number;
  openHours: string;
  phone: string;
  verified: boolean;
}

export interface MarketplaceProduct {
  id: string;
  businessId: string;
  businessName: string;
  name: string;
  category: string;
  price: number;
  mrp: number;
  stock: number;
  description: string;
}

export class BusinessesRepository {
  constructor(private readonly db: DbClient) {}

  async listBusinessesAndProducts(filters?: {
    area?: string;
    maxDistanceKm?: number;
  }): Promise<{
    businesses: LocalBusiness[];
    products: MarketplaceProduct[];
  }> {
    const clauses: string[] = [];
    const params: unknown[] = [];
    const addParam = (val: unknown) => {
      params.push(val);
      return `$${params.length}`;
    };

    if (filters?.area && filters.area.trim().length > 0) {
      clauses.push(`LOWER(area) LIKE LOWER(${addParam(`%${filters.area.trim()}%`)})`);
    }
    if (
      typeof filters?.maxDistanceKm === 'number' &&
      !Number.isNaN(filters.maxDistanceKm) &&
      filters.maxDistanceKm > 0
    ) {
      clauses.push(`distance_km <= ${addParam(filters.maxDistanceKm)}`);
    }

    const where = clauses.length > 0 ? ` WHERE ${clauses.join(' AND ')}` : '';
    const [bizRes, prodRes] = await Promise.all([
      this.db.query(`SELECT * FROM businesses${where} ORDER BY distance_km ASC`, params),
      this.db.query('SELECT * FROM products ORDER BY id ASC'),
    ]);

    const businesses: LocalBusiness[] = bizRes.rows.map((b) => ({
      id: String(b.id),
      name: String(b.name),
      category: String(b.category),
      area: String(b.area),
      distanceKm: Number(b.distance_km),
      rating: Number(b.rating),
      reviewsCount: Number(b.reviews_count),
      openHours: String(b.open_hours),
      phone: String(b.phone),
      verified: Boolean(b.verified),
    }));

    const bizMap = new Map(businesses.map((b) => [b.id, b.name]));

    const products: MarketplaceProduct[] = prodRes.rows
      .filter((p) => (clauses.length > 0 ? bizMap.has(String(p.business_id)) : true))
      .map((p) => ({
        id: String(p.id),
        businessId: String(p.business_id),
        businessName: bizMap.get(String(p.business_id)) ?? 'Local Partner',
        name: String(p.name),
        category: String(p.category),
        price: Number(p.price),
        mrp: Number(p.mrp),
        stock: Number(p.stock),
        description: String(p.description ?? ''),
      }));

    return { businesses, products };
  }
}

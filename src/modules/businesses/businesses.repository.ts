import type { DbClient } from '../../config/database.js';
import { type GovIdType, maskGovId } from '../../utils/security.js';

export interface LocalBusiness {
  id: string;
  ownerUserId?: string;
  name: string;
  category: string;
  area: string;
  distanceKm: number;
  rating: number;
  reviewsCount: number;
  openHours: string;
  phone: string;
  verified: boolean;
  kycStatus?: string;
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

function mapBusiness(b: Record<string, unknown>): LocalBusiness {
  return {
    id: String(b.id),
    ownerUserId: b.owner_user_id ? String(b.owner_user_id) : undefined,
    name: String(b.name),
    category: String(b.category),
    area: String(b.area),
    distanceKm: Number(b.distance_km),
    rating: Number(b.rating),
    reviewsCount: Number(b.reviews_count),
    openHours: String(b.open_hours),
    phone: String(b.phone),
    verified: Boolean(b.verified),
    kycStatus: String(b.kyc_status ?? 'approved'),
  };
}

function mapProduct(p: Record<string, unknown>, businessName: string): MarketplaceProduct {
  return {
    id: String(p.id),
    businessId: String(p.business_id),
    businessName,
    name: String(p.name),
    category: String(p.category),
    price: Number(p.price),
    mrp: Number(p.mrp),
    stock: Number(p.stock),
    description: String(p.description ?? ''),
  };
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
    const clauses: string[] = [`kyc_status = 'approved'`];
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

    const where = ` WHERE ${clauses.join(' AND ')}`;
    const [bizRes, prodRes] = await Promise.all([
      this.db.query(`SELECT * FROM businesses${where} ORDER BY distance_km ASC`, params),
      this.db.query('SELECT * FROM products ORDER BY id ASC'),
    ]);

    const businesses: LocalBusiness[] = bizRes.rows.map(mapBusiness);
    const bizMap = new Map(businesses.map((b) => [b.id, b.name]));

    const products: MarketplaceProduct[] = prodRes.rows
      .filter((p) => bizMap.has(String(p.business_id)))
      .map((p) => mapProduct(p, bizMap.get(String(p.business_id)) ?? 'Local Partner'));

    return { businesses, products };
  }

  async findById(id: string): Promise<LocalBusiness | null> {
    const { rows } = await this.db.query('SELECT * FROM businesses WHERE id = $1', [id]);
    return rows[0] ? mapBusiness(rows[0]) : null;
  }

  async findByOwner(
    ownerUserId: string,
    ownerPhone: string
  ): Promise<{ business: LocalBusiness; products: MarketplaceProduct[] } | null> {
    const digits = ownerPhone.replace(/\D/g, '').slice(-10);
    const { rows } = await this.db.query(
      `SELECT * FROM businesses
       WHERE owner_user_id = $1
          OR RIGHT(REGEXP_REPLACE(phone, '\\D', '', 'g'), 10) = $2
       ORDER BY created_at DESC
       LIMIT 1`,
      [ownerUserId, digits]
    );
    if (!rows[0]) return null;
    const business = mapBusiness(rows[0]);
    const prodRes = await this.db.query(
      'SELECT * FROM products WHERE business_id = $1 ORDER BY created_at DESC',
      [business.id]
    );
    return {
      business,
      products: prodRes.rows.map((p) => mapProduct(p, business.name)),
    };
  }

  async registerBusiness(
    ownerUserId: string,
    input: {
      name: string;
      category: string;
      phone: string;
      area: string;
      openHours: string;
      govIdType: GovIdType;
      idProofNumber: string;
      govIdDocUri: string;
      govIdDocName: string;
    }
  ): Promise<LocalBusiness> {
    const id = `biz-${Date.now()}`;
    const maskedId = maskGovId(input.govIdType, input.idProofNumber);

    const { rows } = await this.db.query(
      `INSERT INTO businesses (
        id, owner_user_id, name, category, phone, area, distance_km, rating,
        reviews_count, open_hours, gov_id_type, id_proof_masked, gov_id_doc_uri,
        gov_id_doc_name, kyc_status, verified
      ) VALUES ($1,$2,$3,$4,$5,$6,1.0,5.0,0,$7,$8,$9,$10,$11,'pending',FALSE)
      RETURNING *`,
      [
        id,
        ownerUserId,
        input.name.trim(),
        input.category.trim(),
        input.phone.trim(),
        input.area.trim(),
        input.openHours.trim(),
        input.govIdType,
        maskedId,
        input.govIdDocUri.trim(),
        input.govIdDocName.trim(),
      ]
    );
    return mapBusiness(rows[0]);
  }

  async addProduct(
    businessId: string,
    businessName: string,
    defaultCategory: string,
    input: {
      name: string;
      category?: string;
      price: number;
      mrp?: number;
      stock: number;
      description?: string;
    }
  ): Promise<MarketplaceProduct> {
    const id = `prod-${Date.now()}-${Math.floor(Math.random() * 999)}`;
    const mrp = Math.max(input.price, input.mrp ?? input.price);
    const category = input.category?.trim() || defaultCategory;
    const { rows } = await this.db.query(
      `INSERT INTO products (id, business_id, name, category, price, mrp, stock, description)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       RETURNING *`,
      [
        id,
        businessId,
        input.name.trim(),
        category,
        input.price,
        mrp,
        input.stock,
        (input.description ?? '').trim(),
      ]
    );
    return mapProduct(rows[0], businessName);
  }

  async listAllForAdmin(): Promise<Record<string, unknown>[]> {
    const { rows } = await this.db.query(
      'SELECT * FROM businesses ORDER BY created_at DESC'
    );
    return rows.map((b) => ({
      ...mapBusiness(b),
      govIdType: String(b.gov_id_type ?? 'aadhaar'),
      idProofMasked: String(b.id_proof_masked ?? 'XXXX'),
      govIdDocUri: (b.gov_id_doc_uri as string | null) ?? null,
      govIdDocName: (b.gov_id_doc_name as string | null) ?? null,
    }));
  }

  async updateKyc(
    id: string,
    status: 'approved' | 'rejected'
  ): Promise<LocalBusiness | null> {
    const verified = status === 'approved';
    const { rows } = await this.db.query(
      `UPDATE businesses SET kyc_status = $1, verified = $2 WHERE id = $3 RETURNING *`,
      [status, verified, id]
    );
    return rows[0] ? mapBusiness(rows[0]) : null;
  }
}

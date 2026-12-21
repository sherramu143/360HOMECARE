import type { DbClient } from '../../config/database.js';

export interface ShowcasePost {
  id: string;
  businessId?: string;
  authorPhone: string;
  partnerName: string;
  businessName: string;
  category: string;
  area: string;
  title: string;
  caption: string;
  mediaType: 'image' | 'video';
  mediaUri: string;
  startingPrice: number;
  serviceId: string;
  likesCount: number;
  createdAt: number;
}

function mapShowcaseRow(r: Record<string, unknown>): ShowcasePost {
  return {
    id: String(r.id),
    businessId: (r.business_id as string) || undefined,
    authorPhone: String(r.author_phone),
    partnerName: String(r.partner_name),
    businessName: String(r.business_name),
    category: String(r.category),
    area: String(r.area),
    title: String(r.title),
    caption: String(r.caption),
    mediaType: (r.media_type as 'image' | 'video') || 'image',
    mediaUri: String(r.media_uri),
    startingPrice: Number(r.starting_price),
    serviceId: String(r.service_id),
    likesCount: Number(r.likes_count),
    createdAt: Number(r.created_at_ms ?? Date.now()),
  };
}

export class ShowcaseRepository {
  constructor(private readonly db: DbClient) {}

  async list(filters?: {
    category?: string;
    businessId?: string;
    businessName?: string;
    authorPhone?: string;
    area?: string;
  }): Promise<ShowcasePost[]> {
    const clauses: string[] = [];
    const params: unknown[] = [];

    const addParam = (val: unknown) => {
      params.push(val);
      return `$${params.length}`;
    };

    if (filters?.category && filters.category !== 'All') {
      clauses.push(`category = ${addParam(filters.category)}`);
    }
    if (filters?.area && filters.area.trim().length > 0 && filters.area !== 'All') {
      clauses.push(`LOWER(area) LIKE LOWER(${addParam(`%${filters.area.trim()}%`)})`);
    }
    if (filters?.businessId && filters?.businessName) {
      const p1 = addParam(filters.businessId);
      const p2 = addParam(filters.businessName);
      clauses.push(
        `(business_id = ${p1} OR LOWER(business_name) = LOWER(${p2}) OR LOWER(partner_name) = LOWER(${p2}))`
      );
    } else if (filters?.businessId) {
      clauses.push(`business_id = ${addParam(filters.businessId)}`);
    } else if (filters?.businessName) {
      const p1 = addParam(filters.businessName);
      clauses.push(`(LOWER(business_name) = LOWER(${p1}) OR LOWER(partner_name) = LOWER(${p1}))`);
    }
    if (filters?.authorPhone) {
      clauses.push(`author_phone = ${addParam(filters.authorPhone)}`);
    }

    const where = clauses.length > 0 ? ` WHERE ${clauses.join(' AND ')}` : '';
    const { rows } = await this.db.query(
      `SELECT *, (EXTRACT(EPOCH FROM created_at) * 1000)::bigint AS created_at_ms
       FROM showcase_posts${where}
       ORDER BY created_at DESC`,
      params
    );

    return rows.map(mapShowcaseRow);
  }

  async create(input: {
    businessId?: string;
    authorPhone: string;
    partnerName: string;
    businessName: string;
    category: string;
    area: string;
    title: string;
    caption: string;
    mediaType: 'image' | 'video';
    mediaUri: string;
    startingPrice: number;
    serviceId: string;
  }): Promise<ShowcasePost> {
    const id = `sc-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`;
    const bizId = (input.businessId ?? '').trim();

    const { rows } = await this.db.query(
      `INSERT INTO showcase_posts (
        id, business_id, author_phone, partner_name, business_name, category, area,
        title, caption, media_type, media_uri, starting_price, service_id, likes_count
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,0)
      RETURNING *, (EXTRACT(EPOCH FROM created_at) * 1000)::bigint AS created_at_ms`,
      [
        id,
        bizId,
        input.authorPhone,
        input.partnerName.trim(),
        input.businessName.trim(),
        input.category.trim(),
        input.area.trim(),
        input.title.trim(),
        input.caption.trim(),
        input.mediaType,
        input.mediaUri.trim(),
        input.startingPrice,
        input.serviceId,
      ]
    );

    return mapShowcaseRow(rows[0]);
  }

  async like(id: string): Promise<ShowcasePost | null> {
    const { rows } = await this.db.query(
      `UPDATE showcase_posts
       SET likes_count = likes_count + 1
       WHERE id = $1
       RETURNING *, (EXTRACT(EPOCH FROM created_at) * 1000)::bigint AS created_at_ms`,
      [id]
    );
    return rows[0] ? mapShowcaseRow(rows[0]) : null;
  }

  async delete(id: string, actorPhone: string, isAdmin: boolean): Promise<boolean> {
    const { rows } = await this.db.query<{ author_phone: string }>(
      'SELECT author_phone FROM showcase_posts WHERE id = $1',
      [id]
    );
    const row = rows[0];
    if (!row) return false;
    if (!isAdmin && row.author_phone !== actorPhone) return false;

    const res = await this.db.query('DELETE FROM showcase_posts WHERE id = $1', [id]);
    return (res.rowCount ?? 0) > 0;
  }
}

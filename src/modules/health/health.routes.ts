import { Router } from 'express';
import type { DbClient } from '../../config/database.js';
import {
  CARE_PLANS_CATALOG,
  LOCALITIES_CATALOG,
  MARKETPLACE_CATEGORIES_CATALOG,
  SERVICE_CATEGORIES_CATALOG,
  SERVICES_CATALOG,
  TECHNICIANS_CATALOG,
} from '../../db/catalog.js';
import { SERVICE_GROUPS_CATALOG } from '../../db/serviceGroupsData.js';
import { asyncHandler } from '../../utils/asyncHandler.js';

function parseStringArray(raw: unknown): string[] {
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function createHealthRouter(db?: DbClient): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'nearby360-api',
      security: 'jwt-otp-rbac-hmac',
      database: 'postgresql',
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/health/live', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'nearby360-api',
      timestamp: new Date().toISOString(),
    });
  });

  router.get(
    '/health/ready',
    asyncHandler(async (_req, res) => {
      if (!db) {
        res.status(503).json({ status: 'unavailable', database: 'not_configured' });
        return;
      }
      try {
        await db.query('SELECT 1');
        res.json({
          status: 'ready',
          database: 'connected',
          timestamp: new Date().toISOString(),
        });
      } catch {
        res.status(503).json({
          status: 'unavailable',
          database: 'disconnected',
          timestamp: new Date().toISOString(),
        });
      }
    })
  );

  router.get(
    '/catalog',
    asyncHandler(async (_req, res) => {
      if (!db) {
        res.json({
          categories: SERVICE_CATEGORIES_CATALOG,
          serviceGroups: SERVICE_GROUPS_CATALOG,
          services: SERVICES_CATALOG,
          carePlans: CARE_PLANS_CATALOG,
          marketplaceCategories: MARKETPLACE_CATEGORIES_CATALOG,
          technicians: TECHNICIANS_CATALOG,
          localities: LOCALITIES_CATALOG,
        });
        return;
      }

      const [catRes, grpRes, srvRes, planRes, mktRes, techRes] = await Promise.all([
        db.query('SELECT * FROM service_categories ORDER BY sort_order ASC'),
        db.query('SELECT * FROM service_groups ORDER BY sort_order ASC'),
        db.query('SELECT * FROM catalog_services ORDER BY sort_order ASC'),
        db.query('SELECT * FROM care_plans ORDER BY sort_order ASC'),
        db.query('SELECT * FROM marketplace_categories ORDER BY sort_order ASC'),
        db.query("SELECT * FROM technicians WHERE kyc_status = 'approved' ORDER BY distance_km ASC"),
      ]);

      const categories = catRes.rows.map((r) => ({
        id: String(r.id),
        name: String(r.name),
        shortName: String(r.short_name),
        icon: String(r.icon),
        color: String(r.color),
        bg: String(r.bg),
        startingPrice: Number(r.starting_price),
        tagline: String(r.tagline),
      }));

      const technicians = techRes.rows.map((t) => ({
        id: String(t.id),
        name: String(t.name),
        specialty: parseStringArray(t.specialty_json),
        area: String(t.area),
        distanceKm: Number(t.distance_km),
        rating: Number(t.rating),
        jobsCompleted: Number(t.jobs_completed),
        experienceYears: Number(t.experience_years),
        verified: Boolean(t.verified),
        responseMins: Number(t.response_mins),
        baseQuoteMultiplier: Number(t.base_quote_multiplier),
        warrantyDays: Number(t.warranty_days),
        languages: parseStringArray(t.languages_json),
        badge: String(t.badge),
        photoUri: (t.photo_uri as string) || undefined,
      }));

      // If static service_groups table is empty, derive groups dynamically from REAL approved technicians only
      let serviceGroups = grpRes.rows.map((r) => ({
        id: String(r.id),
        section: String(r.section) as 'home' | 'beauty' | 'shops',
        name: String(r.name),
        shortName: String(r.short_name),
        mappedCategoryId: String(r.mapped_category_id),
        mappedServiceId: String(r.mapped_service_id),
        icon: String(r.icon),
        color: String(r.color),
        bg: String(r.bg),
        startingPrice: Number(r.starting_price),
        warrantyDays: Number(r.warranty_days),
        subcategories: parseStringArray(r.subcategories_json),
      }));

      let services = srvRes.rows.map((r) => ({
        id: String(r.id),
        categoryId: String(r.category_id),
        title: String(r.title),
        description: String(r.description),
        price: Number(r.price),
        inspectionFee: Number(r.inspection_fee),
        durationMins: Number(r.duration_mins),
        warrantyDays: Number(r.warranty_days),
        rating: Number(r.rating),
        reviewsCount: Number(r.reviews_count),
        popular: Boolean(r.popular),
        includes: parseStringArray(r.includes_json),
      }));

      if (serviceGroups.length === 0 && technicians.length > 0) {
        const activeSpecs = new Set<string>();
        for (const tech of technicians) {
          for (const sp of tech.specialty) {
            activeSpecs.add(sp);
          }
        }
        const matchedCats = categories.filter((c) => activeSpecs.has(c.id));
        serviceGroups = matchedCats.map((cat) => {
          const pros = technicians.filter((t) => t.specialty.includes(cat.id));
          return {
            id: cat.id,
            section: 'home' as const,
            name: cat.name,
            shortName: cat.shortName,
            mappedCategoryId: cat.id,
            mappedServiceId: `srv-${cat.id}`,
            icon: cat.icon,
            color: cat.color,
            bg: cat.bg,
            startingPrice: cat.startingPrice,
            warrantyDays: pros[0]?.warrantyDays ?? 30,
            subcategories: pros.map((p) => `${p.name} · ${p.area.split(',')[0]}`),
          };
        });

        if (services.length === 0) {
          services = matchedCats.map((cat) => {
            const pros = technicians.filter((t) => t.specialty.includes(cat.id));
            return {
              id: `srv-${cat.id}`,
              categoryId: cat.id,
              title: `${cat.name} Service`,
              description: cat.tagline,
              price: cat.startingPrice,
              inspectionFee: 0,
              durationMins: 45,
              warrantyDays: pros[0]?.warrantyDays ?? 30,
              rating: pros[0]?.rating ?? 5,
              reviewsCount: pros.reduce((s, p) => s + p.jobsCompleted, 0),
              popular: true,
              includes: pros.map((p) => `Verified Pro: ${p.name}`),
            };
          });
        }
      }

      res.json({
        categories,
        serviceGroups,
        services,
        carePlans: planRes.rows.map((r) => ({
          id: String(r.id),
          name: String(r.name),
          badge: String(r.badge),
          pricePerYear: Number(r.price_per_year),
          savingsText: String(r.savings_text),
          recommended: Boolean(r.recommended),
          features: parseStringArray(r.features_json),
        })),
        marketplaceCategories: mktRes.rows.map((r) => ({
          id: String(r.id),
          label: String(r.label),
          subLabel: String(r.sub_label),
          section: String(r.section),
          bg: String(r.bg),
        })),
        technicians,
        localities: LOCALITIES_CATALOG,
      });
    })
  );

  return router;
}

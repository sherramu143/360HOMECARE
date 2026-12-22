import type { DbClient } from '../config/database.js';
import {
  CARE_PLANS_CATALOG,
  DEFAULT_TECH_BADGES,
  MARKETPLACE_CATEGORIES_CATALOG,
  SERVICE_CATEGORIES_CATALOG,
  SERVICES_CATALOG,
  TECHNICIANS_CATALOG,
} from './catalog.js';
import { SERVICE_GROUPS_CATALOG } from './serviceGroupsData.js';

export async function seedDatabase(db: DbClient): Promise<void> {
  // 1. Technicians
  const techCount = await db.query<{ c: string }>('SELECT COUNT(*)::text AS c FROM technicians');
  if (Number(techCount.rows[0]?.c ?? 0) === 0) {
    for (const t of TECHNICIANS_CATALOG) {
      const meta = DEFAULT_TECH_BADGES[t.id] ?? {
        exp: 5,
        langs: ['Telugu', 'Hindi'],
        badge: 'Verified Local Pro',
      };
      await db.query(
        `INSERT INTO technicians (
          id, name, phone, specialty_json, area, distance_km, rating, jobs_completed,
          experience_years, verified, response_mins, base_quote_multiplier, warranty_days,
          languages_json, badge, id_proof_number, gov_id_type, kyc_status
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,TRUE,$10,$11,$12,$13,$14,'VERIFIED-KYC','aadhaar','approved')
        ON CONFLICT (id) DO NOTHING`,
        [
          t.id,
          t.name,
          t.phone,
          JSON.stringify(t.specialty),
          t.area,
          t.distanceKm,
          t.rating,
          t.jobsCompleted,
          meta.exp,
          t.responseMins,
          t.baseQuoteMultiplier,
          t.warrantyDays,
          JSON.stringify(meta.langs),
          meta.badge,
        ]
      );
    }
  }

  // 2. Demo household seeding disabled — real per-user rows are created in user_profiles on OTP login
  if (false) {
    await db.query(
      `INSERT INTO household (id, name, phone, email, locality, saved_address, active_plan_id)
       VALUES (1, $1, $2, $3, $4, $5, $6)
       ON CONFLICT (id) DO NOTHING`,
      [
        'Ramesh Kumar',
        '+91 98480 44112',
        'ramesh.kphb@example.com',
        'KPHB Phase 1–3, Hyderabad',
        'Flat 302, Sri Sai Residency, KPHB Phase 3',
        'plan-family',
      ]
    );

    const appliances = [
      ['app-1', 'Living Room Split AC', 'LG', 'Dual Inverter 1.5 Ton', 'ac', '14 Mar 2024', '14 Mar 2027', 'active', 'Due in 5 days', 5, 'ac-jet-service', 'LG-IN-8824109'],
      ['app-2', 'Kitchen RO Purifier', 'Kent', 'Grand+ Mineral RO', 'water_purifier', '10 Jan 2025', '10 Jan 2027', 'expiring_soon', 'Due in 12 days', 12, 'ro-filter-service', 'KNT-RO-553912'],
      ['app-3', 'Front-Load Washing Machine', 'Samsung', 'EcoBubble 7.5 kg', 'appliance', '02 Nov 2022', '02 Nov 2025', 'expired', 'Scheduled in 48 days', 48, 'app-washer-repair', 'SAM-WM-774102'],
      ['app-4', 'Master Bath Geyser', 'AO Smith', 'HSE-SDS 15L', 'appliance', '20 Aug 2024', '20 Aug 2029', 'active', 'Due in 28 days', 28, 'app-geyser-service', 'AOS-GY-309184'],
    ];
    for (const a of appliances) {
      await db.query(
        `INSERT INTO appliances (
          id, name, brand, model, category_id, purchase_date, warranty_expiry,
          warranty_status, next_service_due, reminder_days_left, recommended_service_id, serial_number
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
        ON CONFLICT (id) DO NOTHING`,
        a
      );
    }

    const history = [
      ['h-1', 'app-1', '18 Jun 2026', 'Split AC Foam-Jet Service', 'Ramesh Goud', 599, 'Cleaned filters & outdoor unit. Cooling at 18°C normal.'],
      ['h-2', 'app-2', '12 May 2026', 'RO Complete Service & TDS Check', 'Srinivas Rao', 449, 'Pre-filter replaced. Output TDS calibrated to 72 ppm.'],
      ['h-3', 'app-3', '04 Feb 2026', 'Washing Machine Repair & Check', 'Mohammed Imran', 650, 'Cleared coin trap & replaced inlet mesh filter.'],
    ];
    for (const h of history) {
      await db.query(
        `INSERT INTO appliance_history (id, appliance_id, date, service_title, technician_name, cost, notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (id) DO NOTHING`,
        h
      );
    }

    const bookings = [
      ['BK-36041', 'plumb-tap-leak', 'Tap, Mixer & Pipe Leak Fix', 'plumbing', 'tech-srinivas', 'Srinivas Rao', '+91 98480 12456', 'Today', '5:00 PM – 6:00 PM', 'Flat 302, Sri Sai Residency, KPHB Phase 3', 199, 0, 30, 'on_the_way', 'instant', 'Kitchen sink mixer dripping continuously.'],
      ['BK-35892', 'ac-jet-service', 'Split AC Foam-Jet Service', 'ac', 'tech-ramesh', 'Ramesh Goud', '+91 98481 77890', '18 Nov 2026', '11:00 AM – 12:00 PM', 'Flat 302, Sri Sai Residency, KPHB Phase 3', 599, 0, 30, 'completed', 'instant', 'Living room 1.5T LG Split AC'],
    ];
    for (const b of bookings) {
      await db.query(
        `INSERT INTO bookings (
          id, service_id, service_title, category_id, technician_id, technician_name, technician_phone,
          date_label, time_slot, address, price, discount_applied, warranty_days, status, booking_type, notes
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
        ON CONFLICT (id) DO NOTHING`,
        b
      );
    }

    await db.query(
      `INSERT INTO quote_requests (id, service_id, service_title, category_id, created_at_label, preferred_slot, address, status)
       VALUES ('QT-904', 'ac-gas-refill', 'AC Gas Leak Check & Refill', 'ac', '2 hours ago', 'Tomorrow · 10:00 AM – 12:00 PM', 'Flat 302, Sri Sai Residency, KPHB Phase 3', 'open')
       ON CONFLICT (id) DO NOTHING`
    );

    const offers = [
      ['of-1', 'QT-904', 'tech-ramesh', 'Ramesh Goud', 'KPHB Phase 3 (1.1 km)', 4.9, 642, 2250, 60, 'Available tomorrow 10 AM', 'Includes nitrogen pressure leak test + R32 top-up.'],
      ['of-2', 'QT-904', 'tech-venkatesh', 'Venkatesh Reddy', 'Nizampet Cross Rd (2.1 km)', 4.7, 310, 2050, 30, 'Available tomorrow 11 AM', 'Full gas refill + valve inspection. Spare pipe extra if damaged.'],
    ];
    for (const o of offers) {
      await db.query(
        `INSERT INTO quote_offers (
          id, quote_id, technician_id, technician_name, technician_area,
          rating, jobs_completed, estimated_price, warranty_days, eta_text, note
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
        ON CONFLICT (id) DO NOTHING`,
        o
      );
    }
  }

  // 3. Demo Local Businesses, Products, Messages, Ledger & Showcase
  // Only seeded in tests or when SEED_DEMO_DATA=true (never in production)
  const shouldSeedDemo =
    process.env.SEED_DEMO_DATA === 'true' || process.env.NODE_ENV === 'test';
  if (shouldSeedDemo) {
  const businesses = [
    ['biz-home-1', 'Sri Sai Home Services & Spares', 'Home Services', '+91 98480 31001', 'KPHB Phase 3', 0.8, 4.9, 418, '8:00 AM – 9:30 PM', 'XXXX-XXXX-3101'],
    ['biz-home-2', 'Kukatpally AC & Cooling Care', 'Home Services', '+91 98480 31002', 'Kukatpally Y-Junction', 1.3, 4.8, 295, '8:30 AM – 9:00 PM', 'XXXX-XXXX-3102'],
    ['biz-bty-1', 'Aura Unisex Salon & Beauty Parlour', 'Beauty & Personal Care', '+91 98480 31031', 'KPHB Phase 3', 0.6, 4.9, 392, '9:30 AM – 9:00 PM', 'XXXX-XXXX-3131'],
    ['biz-bty-2', 'Serene Wellness & Day Spa', 'Beauty & Personal Care', '+91 98480 31032', 'Kukatpally Y-Junction', 1.4, 4.8, 184, '10:00 AM – 9:00 PM', 'XXXX-XXXX-3132'],
    ['biz-bty-3', 'Glow Studio Beauty & Personal Care', 'Beauty & Personal Care', '+91 98480 31033', 'KPHB Phase 6', 1.0, 4.8, 246, '9:00 AM – 9:00 PM', 'XXXX-XXXX-3133'],
  ];
  for (const b of businesses) {
    await db.query(
      `INSERT INTO businesses (
        id, name, category, phone, area, distance_km, rating, reviews_count,
        open_hours, gov_id_type, id_proof_masked, kyc_status, verified
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'aadhaar',$10,'approved',TRUE)
      ON CONFLICT (id) DO NOTHING`,
      b
    );
  }

  const products = [
    ['prod-home-ac', 'biz-home-1', 'AC Foam-Jet & Filter Service Pack', 'Home Services', 599, 799, 40, 'AC Repair · Complete indoor + outdoor unit jet wash with 30-day warranty.'],
    ['prod-home-elec', 'biz-home-1', 'Electrician & Plumber Visit Combo', 'Home Services', 299, 449, 50, 'Electrician, Plumber · Up to 2 repair points with transparent spare billing.'],
    ['prod-home-clean', 'biz-home-2', 'Kitchen & Bathroom Deep Cleaning', 'Home Services', 1199, 1599, 25, 'Cleaning · Degreasing, stain removal & sanitization by trained crew.'],
    ['prod-bty-sal', 'biz-bty-1', 'Haircut, Styling & Cleanup Package', 'Beauty & Personal Care', 699, 999, 30, 'Salons, Beauty Parlours · Branded products, hygienic tools & senior stylists.'],
    ['prod-bty-men', 'biz-bty-1', "Men's Haircut, Beard & De-Tan Combo", 'Beauty & Personal Care', 349, 499, 40, 'Salons · Precision haircut, beard styling & soothing face de-tan.'],
    ['prod-bty-spa', 'biz-bty-2', '60-Min Aromatherapy Relaxing Spa', 'Beauty & Personal Care', 1499, 2199, 20, 'Spas · Full-body stress relief massage with essential oils.'],
    ['prod-bty-home', 'biz-bty-3', 'At-Home Facial, Waxing & Manicure Combo', 'Beauty & Personal Care', 899, 1299, 25, 'Beauty Parlours · Certified beautician visits your home with sealed kit.'],
    ['prod-bty-kit', 'biz-bty-3', 'Salon Hair Serum & Skincare Essentials Kit', 'Beauty & Personal Care', 499, 699, 35, 'Personal Care · Paraben-free argan hair serum & vitamin-C cleanser.'],
  ];
  for (const p of products) {
    await db.query(
      `INSERT INTO products (id, business_id, name, category, price, mrp, stock, description)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (id) DO NOTHING`,
      p
    );
  }

  // 4. Messages
  const msgCount = await db.query<{ c: string }>('SELECT COUNT(*)::text AS c FROM messages');
  if (Number(msgCount.rows[0]?.c ?? 0) === 0) {
    await db.query(
      `INSERT INTO messages (id, partner_id, sender_role, sender_name, body)
       VALUES
         ('msg-1', 'tech-srinivas', 'partner', 'Srinivas Rao', 'Hello! I am on the way to KPHB Phase 3 with spare tap washers.'),
         ('msg-2', 'tech-ramesh', 'partner', 'Ramesh Goud', 'Hi, let me know if your Living Room LG AC needs foam jet service this weekend.')
       ON CONFLICT (id) DO NOTHING`
    );
  }

  // 5. Partner Ledger
  const ledCount = await db.query<{ c: string }>('SELECT COUNT(*)::text AS c FROM partner_ledger');
  if (Number(ledCount.rows[0]?.c ?? 0) === 0) {
    await db.query(
      `INSERT INTO partner_ledger (id, partner_id, booking_or_order_id, entry_type, amount, note)
       VALUES
         ('led-1', 'tech-ramesh', 'BK-35892', 'earning', 599, 'Split AC Foam-Jet Service'),
         ('led-2', 'tech-ramesh', 'BK-35801', 'earning', 1850, 'AC Gas Refill · KPHB Phase 4'),
         ('led-3', 'tech-ramesh', 'PAY-104', 'payout', -1500, 'UPI Settlement to HDFC ****4102')
       ON CONFLICT (id) DO NOTHING`
    );
  }

  // 6. Showcase Posts
  const scCount = await db.query<{ c: string }>('SELECT COUNT(*)::text AS c FROM showcase_posts');
  if (Number(scCount.rows[0]?.c ?? 0) === 0) {
    const posts = [
      ['sc-flower-1', 'biz-home-1', '+91 98480 31001', 'Ananya Rao', 'Sri Sai Home Services & Spares', 'Flower & Event Decor', 'KPHB Phase 2', 'Wedding Stage & Haldi Marigold Floral Decor', 'Fresh marigold, jasmine & orchid entrance arch installed in 3 hrs across Kukatpally & KPHB.', 'image', 'local:shop', 3499, 'app-geyser-service', 42],
      ['sc-bridal-1', 'biz-bty-1', '+91 98480 31031', 'Ananya Rao', 'Aura Unisex Salon & Beauty Parlour', 'Beauty & Bridal', 'KPHB Phase 3', 'HD Bridal Makeup & Flower Jada Styling', 'Waterproof matte bridal finish + fresh mallige poola jada done at home.', 'image', 'local:beauty', 4999, 'clean-kitchen-pest', 38],
      ['sc-wood-1', 'tech-ramesh', '+91 98480 31001', 'Ramesh Goud', 'Ramesh Goud', 'Carpentry & Interior', 'KPHB Phase 3', 'Modular Crockery Unit & Hinge Refit', 'Soft-close Hettich hinges + moisture-resistant marine ply shutter installation.', 'image', 'local:carpenter', 2999, 'app-geyser-service', 29],
      ['sc-paint-1', 'tech-srinivas', '+91 98480 31002', 'Srinivas Rao', 'Srinivas Rao', 'Interior & Painting', 'Kukatpally Housing Board', 'Warm Royale Texture Accent Wall Finish', 'Dust-free putty sanding + 2 coats Asian Royale Play metallic finish in 1 day.', 'image', 'local:painter', 1899, 'elec-switch-fan', 24],
      ['sc-ac-1', 'biz-home-2', '+91 98480 31002', 'Srinivas Rao', 'Kukatpally AC & Cooling Care', 'AC & Home Services', 'Kukatpally Y-Junction', 'Foam-Jet Split AC Coil Deep Clean', 'Before & after coil wash removing 99% dust & restoring peak cooling.', 'image', 'local:ac', 599, 'ac-foam-jet', 31],
    ];
    for (const s of posts) {
      await db.query(
        `INSERT INTO showcase_posts (
          id, business_id, author_phone, partner_name, business_name, category, area,
          title, caption, media_type, media_uri, starting_price, service_id, likes_count
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
        ON CONFLICT (id) DO NOTHING`,
        s
      );
    }
  }
  }

  // 7. Catalog Tables (Service Categories, Services, 27 Service Groups, Care Plans, Marketplace Categories)
  for (let i = 0; i < SERVICE_CATEGORIES_CATALOG.length; i++) {
    const c = SERVICE_CATEGORIES_CATALOG[i];
    await db.query(
      `INSERT INTO service_categories (id, name, short_name, icon, color, bg, starting_price, tagline, sort_order)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         short_name = EXCLUDED.short_name,
         icon = EXCLUDED.icon,
         color = EXCLUDED.color,
         bg = EXCLUDED.bg,
         starting_price = EXCLUDED.starting_price,
         tagline = EXCLUDED.tagline,
         sort_order = EXCLUDED.sort_order`,
      [c.id, c.name, c.shortName, c.icon, c.color, c.bg, c.startingPrice, c.tagline, i]
    );
  }

  if (shouldSeedDemo) {
  for (let i = 0; i < SERVICES_CATALOG.length; i++) {
    const s = SERVICES_CATALOG[i];
    await db.query(
      `INSERT INTO catalog_services (
        id, category_id, title, description, price, inspection_fee, duration_mins,
        warranty_days, rating, reviews_count, popular, includes_json, sort_order
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
      ON CONFLICT (id) DO UPDATE SET
        category_id = EXCLUDED.category_id,
        title = EXCLUDED.title,
        description = EXCLUDED.description,
        price = EXCLUDED.price,
        inspection_fee = EXCLUDED.inspection_fee,
        duration_mins = EXCLUDED.duration_mins,
        warranty_days = EXCLUDED.warranty_days,
        rating = EXCLUDED.rating,
        reviews_count = EXCLUDED.reviews_count,
        popular = EXCLUDED.popular,
        includes_json = EXCLUDED.includes_json,
        sort_order = EXCLUDED.sort_order`,
      [
        s.id,
        s.categoryId,
        s.title,
        s.description,
        s.price,
        s.inspectionFee,
        s.durationMins,
        s.warrantyDays,
        s.rating,
        s.reviewsCount,
        Boolean(s.popular),
        JSON.stringify(s.includes),
        i,
      ]
    );
  }
  }

  if (shouldSeedDemo) {
  for (let i = 0; i < SERVICE_GROUPS_CATALOG.length; i++) {
    const g = SERVICE_GROUPS_CATALOG[i];
    await db.query(
      `INSERT INTO service_groups (
        id, section, name, short_name, mapped_category_id, mapped_service_id,
        icon, color, bg, starting_price, warranty_days, subcategories_json, sort_order
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
      ON CONFLICT (id) DO UPDATE SET
        section = EXCLUDED.section,
        name = EXCLUDED.name,
        short_name = EXCLUDED.short_name,
        mapped_category_id = EXCLUDED.mapped_category_id,
        mapped_service_id = EXCLUDED.mapped_service_id,
        icon = EXCLUDED.icon,
        color = EXCLUDED.color,
        bg = EXCLUDED.bg,
        starting_price = EXCLUDED.starting_price,
        warranty_days = EXCLUDED.warranty_days,
        subcategories_json = EXCLUDED.subcategories_json,
        sort_order = EXCLUDED.sort_order`,
      [
        g.id,
        g.section,
        g.name,
        g.shortName,
        g.mappedCategoryId,
        g.mappedServiceId,
        g.icon,
        g.color,
        g.bg,
        g.startingPrice,
        g.warrantyDays,
        JSON.stringify(g.subcategories),
        i,
      ]
    );
  }
  }

  for (let i = 0; i < CARE_PLANS_CATALOG.length; i++) {
    const p = CARE_PLANS_CATALOG[i];
    await db.query(
      `INSERT INTO care_plans (
        id, name, badge, price_per_year, savings_text, recommended, features_json, sort_order
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        badge = EXCLUDED.badge,
        price_per_year = EXCLUDED.price_per_year,
        savings_text = EXCLUDED.savings_text,
        recommended = EXCLUDED.recommended,
        features_json = EXCLUDED.features_json,
        sort_order = EXCLUDED.sort_order`,
      [
        p.id,
        p.name,
        p.badge,
        p.pricePerYear,
        p.savingsText,
        Boolean(p.recommended),
        JSON.stringify(p.features),
        i,
      ]
    );
  }

  for (let i = 0; i < MARKETPLACE_CATEGORIES_CATALOG.length; i++) {
    const m = MARKETPLACE_CATEGORIES_CATALOG[i];
    await db.query(
      `INSERT INTO marketplace_categories (id, label, sub_label, section, bg, sort_order)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (id) DO UPDATE SET
         label = EXCLUDED.label,
         sub_label = EXCLUDED.sub_label,
         section = EXCLUDED.section,
         bg = EXCLUDED.bg,
         sort_order = EXCLUDED.sort_order`,
      [m.id, m.label, m.subLabel, m.section, m.bg, i]
    );
  }
}

export async function resetSeedData(db: DbClient): Promise<void> {
  await db.withTransaction(async (tx) => {
    await tx.query('DELETE FROM quote_offers');
    await tx.query('DELETE FROM quote_requests');
    await tx.query('DELETE FROM bookings');
    await tx.query('DELETE FROM appliance_history');
    await tx.query('DELETE FROM appliances');
    await tx.query('DELETE FROM technicians');
    await tx.query('DELETE FROM user_profiles');
  });
  await seedDatabase(db);
}

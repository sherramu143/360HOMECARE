# Nearby360 / HomeCare 360 — Modular Backend (Node.js + Express + TypeScript + PostgreSQL)

Standalone, service-oriented backend API for the **HomeCare 360 / Nearby360** mobile & admin applications, backed by **PostgreSQL (`pg`)** across all 19 tables.

## Architecture

```text
src/
├── server.ts                  # HTTP entrypoint (port 4360), Postgres schema sync & seed
├── app.ts                     # Express app factory with dependency injection & /api/v1 rewrite
├── config/
│   ├── env.ts                 # Zod-validated environment configuration
│   └── database.ts            # PostgreSQL pg.Pool + transaction helper (DbClient)
├── db/
│   ├── schema.sql             # 19-table PostgreSQL schema (with atomic slot-lock unique index)
│   ├── catalog.ts             # Services, technicians & Care Plan pricing constants
│   └── seed.ts                # Idempotent database seeding & reset helper
├── middleware/
│   ├── authenticate.ts        # HS256 Bearer JWT verification
│   ├── authorize.ts           # RBAC role guard (customer | partner | admin)
│   ├── rateLimiter.ts         # Sliding-window rate limiters
│   └── errorHandler.ts        # Zod 400, AppError, PostgreSQL 23505 -> 409, 500 handler
├── utils/
│   ├── errors.ts              # Typed HTTP error classes
│   ├── asyncHandler.ts        # Express async wrapper
│   └── security.ts            # Salted SHA-256 OTP, HS256 JWT, HMAC payments, Gov ID masking
└── modules/                   # Each module: repository, service, validation, routes
    ├── admin/                 # Analytics KPIs, KYC moderation, audit logs (admin only)
    ├── appliances/            # My Home appliance vault CRUD
    ├── audit/                 # Immutable security & business audit log service
    ├── auth/                  # OTP request/verify, JWT issuance, /auth/me
    ├── bookings/              # Atomic slot-lock bookings, lifecycle, review, repeat, warranty
    ├── businesses/            # Local shops & products catalog
    ├── chat/                  # Customer <-> Partner messaging
    ├── health/                # /api/health & /api/catalog
    ├── locations/             # Nominatim geocoding search & reverse geocode
    ├── orders/                # Cart checkout with server-computed totals & order history
    ├── partners/              # Registration, Gov ID KYC masking, profile photo, earnings ledger
    ├── payments/              # Razorpay/UPI order creation & HMAC-SHA256 verification
    ├── quotes/                # Quote requests, partner bids & quote acceptance
    ├── showcase/              # Proof-of-work photo/video feed, filtering, likes, delete
    ├── state/                 # App hydration (/state), profile, Care Plans, user_addresses, reset
    └── uploads/               # Base64 photo/video upload validation (<= 12 MB)
```

## Quick Start

```bash
cp .env.example .env
# Edit .env with your PostgreSQL DATABASE_URL
npm install
npm run dev
```

## Scripts

- `npm run dev` — Start development server with live reload (`tsx watch`) on port `4360`
- `npm run build` — Compile TypeScript to `dist/`
- `npm start` — Run compiled production server (`node dist/server.js`)
- `npm run typecheck` — Run `tsc --noEmit`
- `npm test` — Run end-to-end PostgreSQL integration test suite (uses embedded PGlite, no external DB required)

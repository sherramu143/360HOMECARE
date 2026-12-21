-- Migration 002: Replace singleton household(id = 1) with real per-user PostgreSQL tables.
-- Safe to run multiple times (idempotent) on the live PostgreSQL database.

BEGIN;

-- 1. Real per-user profiles table linked to users(id)
CREATE TABLE IF NOT EXISTS user_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  locality TEXT NOT NULL DEFAULT '',
  saved_address TEXT NOT NULL DEFAULT '',
  active_plan_id TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Backfill one user_profiles row per existing user
INSERT INTO user_profiles (user_id, name, phone, email, locality, saved_address, active_plan_id)
SELECT
  u.id,
  COALESCE(u.name, ''),
  u.phone,
  COALESCE(u.email, ''),
  '',
  '',
  NULL
FROM users u
ON CONFLICT (user_id) DO NOTHING;

-- 3. Migrate the old singleton household(id = 1) row ONLY to its matching phone owner (if present)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'household'
  ) THEN
    UPDATE user_profiles up
    SET
      name = CASE WHEN h.name <> '' THEN h.name ELSE up.name END,
      email = CASE WHEN h.email <> '' THEN h.email ELSE up.email END,
      locality = CASE WHEN h.locality <> '' THEN h.locality ELSE up.locality END,
      saved_address = CASE WHEN h.saved_address <> '' THEN h.saved_address ELSE up.saved_address END,
      active_plan_id = COALESCE(h.active_plan_id, up.active_plan_id),
      updated_at = NOW()
    FROM household h
    WHERE h.id = 1
      AND RIGHT(REGEXP_REPLACE(up.phone, '\D', '', 'g'), 10)
        = RIGHT(REGEXP_REPLACE(h.phone, '\D', '', 'g'), 10);
  END IF;
END $$;

-- 4. Add real user_id scoping columns + indexes across all user-owned tables
ALTER TABLE appliances ADD COLUMN IF NOT EXISTS user_id TEXT REFERENCES users(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_appliances_user_id ON appliances (user_id);

ALTER TABLE bookings ADD COLUMN IF NOT EXISTS user_id TEXT REFERENCES users(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_bookings_user_id ON bookings (user_id);

ALTER TABLE quote_requests ADD COLUMN IF NOT EXISTS user_id TEXT REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE quote_requests ADD COLUMN IF NOT EXISTS customer_budget INTEGER;
ALTER TABLE quote_requests ADD COLUMN IF NOT EXISTS requote_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE quote_requests ADD COLUMN IF NOT EXISTS customer_note TEXT;
CREATE INDEX IF NOT EXISTS idx_quote_requests_user_id ON quote_requests (user_id);

ALTER TABLE technicians ADD COLUMN IF NOT EXISTS user_id TEXT REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE orders ADD COLUMN IF NOT EXISTS user_id TEXT REFERENCES users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders (user_id);

ALTER TABLE payment_orders ADD COLUMN IF NOT EXISTS user_id TEXT REFERENCES users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_payment_orders_user_id ON payment_orders (user_id);

ALTER TABLE messages ADD COLUMN IF NOT EXISTS user_id TEXT REFERENCES users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_messages_thread ON messages (partner_id, user_id, created_at);

CREATE INDEX IF NOT EXISTS idx_user_addresses_user_id ON user_addresses (user_id);

-- 5. Backfill orders & payment_orders user_id from matching phone
UPDATE orders o
SET user_id = u.id
FROM users u
WHERE o.user_id IS NULL
  AND RIGHT(REGEXP_REPLACE(o.user_phone, '\D', '', 'g'), 10)
    = RIGHT(REGEXP_REPLACE(u.phone, '\D', '', 'g'), 10);

UPDATE payment_orders p
SET user_id = u.id
FROM users u
WHERE p.user_id IS NULL
  AND RIGHT(REGEXP_REPLACE(p.user_phone, '\D', '', 'g'), 10)
    = RIGHT(REGEXP_REPLACE(u.phone, '\D', '', 'g'), 10);

-- 6. Drop the legacy singleton table once migrated
-- (Uncomment after deploying the updated backend API that reads user_profiles instead of household.)
-- DROP TABLE IF EXISTS household;

COMMIT;

-- 006_production_hardening.sql
-- Idempotent, backward-compatible production hardening tables and constraints.

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  idempotency_key TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  scope TEXT NOT NULL,
  response_json TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notification_outbox (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  recipient_user_id TEXT,
  recipient_phone TEXT,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_notification_outbox_status
  ON notification_outbox (status, created_at);

CREATE TABLE IF NOT EXISTS booking_status_history (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT NOT NULL,
  actor_id TEXT,
  actor_role TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_booking_status_history_booking
  ON booking_status_history (booking_id, created_at);

CREATE TABLE IF NOT EXISTS order_status_history (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT NOT NULL,
  actor_id TEXT,
  actor_role TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_order_status_history_order
  ON order_status_history (order_id, created_at);

-- Prevent double-booking the same technician for the exact same active slot.
-- Uses DO block so pre-existing dev duplicates never fail deployment.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes WHERE indexname = 'idx_bookings_active_tech_slot'
  ) THEN
    CREATE UNIQUE INDEX idx_bookings_active_tech_slot
      ON bookings (technician_id, date_label, time_slot)
      WHERE status NOT IN ('cancelled', 'completed');
  END IF;
EXCEPTION WHEN unique_violation THEN
  RAISE NOTICE 'Skipped idx_bookings_active_tech_slot due to existing duplicate active slots';
END $$;

INSERT INTO schema_migrations (version)
VALUES ('006_production_hardening.sql')
ON CONFLICT (version) DO NOTHING;

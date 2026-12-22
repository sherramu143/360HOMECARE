-- Nearby360 / HomeCare 360 Production PostgreSQL Schema (19 Tables)

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  phone TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('customer', 'partner', 'admin')),
  name TEXT,
  email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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

CREATE TABLE IF NOT EXISTS appliances (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  brand TEXT NOT NULL,
  model TEXT NOT NULL,
  category_id TEXT NOT NULL,
  purchase_date TEXT NOT NULL,
  warranty_expiry TEXT NOT NULL,
  warranty_status TEXT NOT NULL,
  next_service_due TEXT NOT NULL,
  reminder_days_left INTEGER NOT NULL,
  recommended_service_id TEXT NOT NULL,
  serial_number TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS appliance_history (
  id TEXT PRIMARY KEY,
  appliance_id TEXT NOT NULL REFERENCES appliances(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  service_title TEXT NOT NULL,
  technician_name TEXT NOT NULL,
  cost INTEGER NOT NULL,
  notes TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS technicians (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  specialty_json TEXT NOT NULL,
  area TEXT NOT NULL,
  distance_km NUMERIC(5,2) NOT NULL DEFAULT 1.0,
  rating NUMERIC(3,2) NOT NULL DEFAULT 5.0,
  jobs_completed INTEGER NOT NULL DEFAULT 0,
  experience_years INTEGER NOT NULL DEFAULT 0,
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  response_mins INTEGER NOT NULL DEFAULT 25,
  base_quote_multiplier NUMERIC(4,2) NOT NULL DEFAULT 1.0,
  warranty_days INTEGER NOT NULL DEFAULT 30,
  languages_json TEXT NOT NULL,
  badge TEXT NOT NULL,
  id_proof_number TEXT,
  gov_id_type TEXT NOT NULL DEFAULT 'aadhaar',
  gov_id_doc_uri TEXT,
  gov_id_doc_name TEXT,
  photo_uri TEXT NOT NULL DEFAULT '',
  kyc_status TEXT NOT NULL DEFAULT 'pending' CHECK (kyc_status IN ('pending', 'approved', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS quote_requests (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  service_id TEXT NOT NULL,
  service_title TEXT NOT NULL,
  category_id TEXT NOT NULL,
  created_at_label TEXT NOT NULL,
  preferred_slot TEXT NOT NULL,
  address TEXT NOT NULL,
  customer_budget INTEGER,
  requote_count INTEGER NOT NULL DEFAULT 0,
  customer_note TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_quote_requests_user_id ON quote_requests (user_id);

CREATE TABLE IF NOT EXISTS quote_offers (
  id TEXT PRIMARY KEY,
  quote_id TEXT NOT NULL REFERENCES quote_requests(id) ON DELETE CASCADE,
  technician_id TEXT NOT NULL,
  technician_name TEXT NOT NULL,
  technician_area TEXT NOT NULL,
  rating NUMERIC(3,2) NOT NULL,
  jobs_completed INTEGER NOT NULL,
  estimated_price INTEGER NOT NULL,
  warranty_days INTEGER NOT NULL,
  eta_text TEXT NOT NULL,
  note TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_addresses (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label TEXT NOT NULL DEFAULT 'Home',
  locality TEXT NOT NULL,
  full_address TEXT NOT NULL,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS otp_codes (
  phone TEXT PRIMARY KEY,
  otp_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS businesses (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  phone TEXT NOT NULL,
  area TEXT NOT NULL,
  distance_km NUMERIC(5,2) NOT NULL DEFAULT 1.0,
  rating NUMERIC(3,2) NOT NULL DEFAULT 5.0,
  reviews_count INTEGER NOT NULL DEFAULT 0,
  open_hours TEXT NOT NULL DEFAULT '8:00 AM – 9:00 PM',
  gov_id_type TEXT NOT NULL DEFAULT 'aadhaar',
  id_proof_masked TEXT NOT NULL,
  gov_id_doc_uri TEXT,
  gov_id_doc_name TEXT,
  kyc_status TEXT NOT NULL DEFAULT 'pending' CHECK (kyc_status IN ('pending', 'approved', 'rejected')),
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  price INTEGER NOT NULL CHECK (price > 0),
  mrp INTEGER NOT NULL,
  stock INTEGER NOT NULL DEFAULT 20,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  service_id TEXT NOT NULL,
  service_title TEXT NOT NULL,
  category_id TEXT NOT NULL,
  technician_id TEXT NOT NULL,
  technician_name TEXT NOT NULL,
  technician_phone TEXT NOT NULL,
  date_label TEXT NOT NULL,
  time_slot TEXT NOT NULL,
  address TEXT NOT NULL,
  price INTEGER NOT NULL,
  discount_applied INTEGER NOT NULL DEFAULT 0,
  warranty_days INTEGER NOT NULL DEFAULT 30,
  status TEXT NOT NULL,
  booking_type TEXT NOT NULL,
  notes TEXT,
  rating INTEGER,
  review_comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_appliances_user_id ON appliances (user_id);
CREATE INDEX IF NOT EXISTS idx_bookings_user_id ON bookings (user_id);

-- Atomic slot locking: prevents double-booking same technician for active jobs
CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_atomic_slot
  ON bookings (technician_id, date_label, time_slot)
  WHERE status NOT IN ('cancelled', 'completed');

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  user_phone TEXT NOT NULL,
  business_id TEXT NOT NULL,
  business_name TEXT NOT NULL,
  address TEXT NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'UPI',
  subtotal INTEGER NOT NULL,
  delivery_fee INTEGER NOT NULL DEFAULT 29,
  total_amount INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'confirmed',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  product_name_snapshot TEXT NOT NULL,
  unit_price_snapshot INTEGER NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0)
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  partner_id TEXT NOT NULL,
  sender_role TEXT NOT NULL CHECK (sender_role IN ('customer', 'partner')),
  sender_name TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payment_orders (
  id TEXT PRIMARY KEY,
  user_phone TEXT NOT NULL,
  item_type TEXT NOT NULL,
  item_id TEXT NOT NULL,
  amount INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'created',
  payment_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS partner_ledger (
  id TEXT PRIMARY KEY,
  partner_id TEXT NOT NULL,
  booking_or_order_id TEXT NOT NULL,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('earning', 'payout', 'adjustment')),
  amount INTEGER NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_partner_ledger_partner_created
  ON partner_ledger (partner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS partner_payout_accounts (
  partner_id TEXT PRIMARY KEY REFERENCES technicians(id) ON DELETE CASCADE,
  account_holder_name TEXT NOT NULL,
  bank_name TEXT NOT NULL,
  account_number_encrypted TEXT NOT NULL,
  account_number_masked TEXT NOT NULL,
  ifsc_code TEXT NOT NULL,
  upi_id TEXT,
  cashfree_bene_id TEXT,
  payout_verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS partner_payouts (
  id TEXT PRIMARY KEY,
  partner_id TEXT NOT NULL REFERENCES technicians(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL UNIQUE,
  transfer_mode TEXT NOT NULL CHECK (transfer_mode IN ('bank_imps', 'upi')),
  amount INTEGER NOT NULL CHECK (amount >= 100),
  account_masked TEXT NOT NULL,
  ifsc_code TEXT,
  upi_id TEXT,
  gateway_provider TEXT NOT NULL DEFAULT 'cashfree',
  gateway_transfer_id TEXT,
  gateway_utr TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'success', 'failed', 'reversed')),
  failure_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_partner_payouts_partner_created
  ON partner_payouts (partner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS showcase_posts (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL DEFAULT '',
  author_phone TEXT NOT NULL,
  partner_name TEXT NOT NULL,
  business_name TEXT NOT NULL,
  category TEXT NOT NULL,
  area TEXT NOT NULL,
  title TEXT NOT NULL,
  caption TEXT NOT NULL,
  media_type TEXT NOT NULL CHECK (media_type IN ('image', 'video')),
  media_uri TEXT NOT NULL,
  starting_price INTEGER NOT NULL CHECK (starting_price > 0),
  service_id TEXT NOT NULL,
  likes_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_showcase_business_id ON showcase_posts (business_id);
CREATE INDEX IF NOT EXISTS idx_showcase_category ON showcase_posts (category);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_phone TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  target_id TEXT,
  meta TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS service_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  icon TEXT NOT NULL,
  color TEXT NOT NULL,
  bg TEXT NOT NULL,
  starting_price INTEGER NOT NULL,
  tagline TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS catalog_services (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  price INTEGER NOT NULL,
  inspection_fee INTEGER NOT NULL DEFAULT 0,
  duration_mins INTEGER NOT NULL DEFAULT 45,
  warranty_days INTEGER NOT NULL DEFAULT 30,
  rating NUMERIC(3,2) NOT NULL DEFAULT 4.8,
  reviews_count INTEGER NOT NULL DEFAULT 100,
  popular BOOLEAN NOT NULL DEFAULT FALSE,
  includes_json TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS service_groups (
  id TEXT PRIMARY KEY,
  section TEXT NOT NULL CHECK (section IN ('home', 'beauty', 'shops')),
  name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  mapped_category_id TEXT NOT NULL,
  mapped_service_id TEXT NOT NULL,
  icon TEXT NOT NULL,
  color TEXT NOT NULL,
  bg TEXT NOT NULL,
  starting_price INTEGER NOT NULL,
  warranty_days INTEGER NOT NULL DEFAULT 30,
  subcategories_json TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS care_plans (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  badge TEXT NOT NULL,
  price_per_year INTEGER NOT NULL,
  savings_text TEXT NOT NULL,
  recommended BOOLEAN NOT NULL DEFAULT FALSE,
  features_json TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS marketplace_categories (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  sub_label TEXT NOT NULL,
  section TEXT NOT NULL,
  bg TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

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

CREATE TABLE IF NOT EXISTS booking_status_history (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT NOT NULL,
  actor_id TEXT,
  actor_role TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_status_history (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT NOT NULL,
  actor_id TEXT,
  actor_role TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

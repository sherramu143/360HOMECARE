-- Migration 003: Remove seeded mock/demo rows from production RDS.
-- Leaves ALL real registered users, user_profiles, technicians, businesses, products, and bookings untouched.
-- Safe to run multiple times (idempotent).

BEGIN;

-- Demo showcase posts
DELETE FROM showcase_posts
WHERE id IN ('sc-flower-1', 'sc-bridal-1', 'sc-wood-1', 'sc-paint-1', 'sc-ac-1');

-- Demo products (cascade-safe)
DELETE FROM products
WHERE id IN (
  'prod-home-ac', 'prod-home-elec', 'prod-home-clean',
  'prod-bty-sal', 'prod-bty-men', 'prod-bty-spa', 'prod-bty-home', 'prod-bty-kit'
);

-- Demo local businesses
DELETE FROM businesses
WHERE id IN ('biz-home-1', 'biz-home-2', 'biz-bty-1', 'biz-bty-2', 'biz-bty-3');

-- Demo chat messages & partner ledger entries
DELETE FROM messages WHERE id IN ('msg-1', 'msg-2');
DELETE FROM partner_ledger WHERE id IN ('led-1', 'led-2', 'led-3');

-- Demo quotes, bookings & appliances (if any exist from initial seed)
DELETE FROM quote_offers WHERE quote_id IN ('QT-904', 'QT-891');
DELETE FROM quote_requests WHERE id IN ('QT-904', 'QT-891');
DELETE FROM bookings WHERE id IN ('BK-36041', 'BK-35892');
DELETE FROM appliance_history WHERE appliance_id IN ('app-1', 'app-2', 'app-3', 'app-4');
DELETE FROM appliances WHERE id IN ('app-1', 'app-2', 'app-3', 'app-4');

COMMIT;

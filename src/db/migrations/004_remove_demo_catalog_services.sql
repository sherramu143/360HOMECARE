-- Migration 004: Remove pre-seeded demo rows from catalog_services.
-- Keeps service_categories, service_groups, care_plans, marketplace_categories,
-- and ALL real partner/user data intact.

BEGIN;

DELETE FROM catalog_services
WHERE id IN (
  'ac-jet-service',
  'ac-gas-refill',
  'plumb-tap-leak',
  'plumb-motor-check',
  'elec-switch-fan',
  'elec-mcb-inverter',
  'ro-filter-service',
  'app-washer-repair',
  'app-geyser-service',
  'clean-kitchen-pest'
);

COMMIT;

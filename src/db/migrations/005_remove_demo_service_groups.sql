-- Migration 005: Remove pre-seeded static service_groups category tiles.
-- Keeps ALL real registered users, user_profiles, technicians, businesses, products, showcase_posts, and bookings untouched.
-- Safe to run multiple times (idempotent).

BEGIN;

DELETE FROM service_groups;

COMMIT;

import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import type { BookingsService } from './bookings.service.js';
import { createBookingSchema, reviewBookingSchema } from './bookings.validation.js';

export function createBookingsRouter(service: BookingsService): Router {
  const router = Router();

  router.post(
    '/bookings',
    asyncHandler(async (req, res) => {
      const body = createBookingSchema.parse(req.body);
      const rawKey = req.header('idempotency-key')?.trim();
      const result = await service.createBooking(
        req.user!,
        body,
        rawKey && rawKey.length <= 128 ? rawKey : undefined
      );
      res.status(201).json(result);
    })
  );

  router.patch(
    '/bookings/:id/advance',
    asyncHandler(async (req, res) => {
      const result = await service.advanceBooking(req.user!, String(req.params.id));
      res.json(result);
    })
  );

  router.patch(
    '/bookings/:id/cancel',
    asyncHandler(async (req, res) => {
      const result = await service.cancelBooking(req.user!, String(req.params.id));
      res.json(result);
    })
  );

  router.post(
    '/bookings/:id/review',
    asyncHandler(async (req, res) => {
      const { rating, comment } = reviewBookingSchema.parse(req.body);
      const result = await service.reviewBooking(
        req.user!,
        String(req.params.id),
        rating,
        comment
      );
      res.json(result);
    })
  );

  router.post(
    '/bookings/:id/repeat',
    asyncHandler(async (req, res) => {
      const result = await service.repeatBooking(req.user!, String(req.params.id));
      res.status(201).json(result);
    })
  );

  router.post(
    '/bookings/:id/warranty-claim',
    asyncHandler(async (req, res) => {
      const result = await service.claimWarranty(req.user!, String(req.params.id));
      res.status(201).json(result);
    })
  );

  return router;
}

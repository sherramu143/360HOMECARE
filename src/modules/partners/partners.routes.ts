import { Router, type RequestHandler } from 'express';
import { requireRole } from '../../middleware/authorize.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import type { PartnersService } from './partners.service.js';
import {
  payoutAccountSchema,
  registerPartnerSchema,
  requestPayoutSchema,
  updatePartnerPhotoSchema,
} from './partners.validation.js';

export function createPartnersRouter(
  service: PartnersService,
  payoutLimiter?: RequestHandler
): Router {
  const router = Router();
  const applyPayoutLimit: RequestHandler = payoutLimiter
    ? payoutLimiter
    : (_req, _res, next) => next();

  router.get(
    '/partners/me',
    asyncHandler(async (req, res) => {
      const result = await service.getMyProfile(req.user!.phone);
      res.json(result);
    })
  );

  router.patch(
    '/partners/me/photo',
    requireRole('partner', 'admin'),
    asyncHandler(async (req, res) => {
      const { photoUri } = updatePartnerPhotoSchema.parse(req.body);
      const result = await service.updateMyPhoto(req.user!, photoUri);
      res.json(result);
    })
  );

  router.get(
    '/partners/me/payout-account',
    requireRole('partner', 'admin'),
    asyncHandler(async (req, res) => {
      const result = await service.getMyPayoutAccount(req.user!);
      res.json(result);
    })
  );

  router.put(
    '/partners/me/payout-account',
    requireRole('partner', 'admin'),
    asyncHandler(async (req, res) => {
      const body = payoutAccountSchema.parse(req.body);
      const result = await service.saveMyPayoutAccount(req.user!, body);
      res.json(result);
    })
  );

  router.post(
    '/partners/register',
    asyncHandler(async (req, res) => {
      const body = registerPartnerSchema.parse(req.body);
      const result = await service.registerPartner(req.user!, body);
      res.status(201).json(result);
    })
  );

  router.get(
    '/partner/earnings',
    asyncHandler(async (req, res) => {
      const earnings = await service.getEarnings(req.user!);
      res.json(earnings);
    })
  );

  router.get(
    '/partner/payouts',
    requireRole('partner', 'admin'),
    asyncHandler(async (req, res) => {
      const result = await service.listMyPayouts(req.user!);
      res.json(result);
    })
  );

  router.post(
    '/partner/payouts',
    requireRole('partner', 'admin'),
    applyPayoutLimit,
    asyncHandler(async (req, res) => {
      const headerKey =
        typeof req.headers['idempotency-key'] === 'string'
          ? req.headers['idempotency-key']
          : undefined;
      const body = requestPayoutSchema.parse(req.body);
      const result = await service.requestPayout(req.user!, {
        ...body,
        idempotencyKey: body.idempotencyKey ?? headerKey,
      });
      res.status(201).json(result);
    })
  );

  return router;
}

export function createCashfreePayoutWebhookRouter(service: PartnersService): Router {
  const router = Router();

  router.post(
    '/payments/cashfree/payout-webhook',
    asyncHandler(async (req, res) => {
      const rawBody =
        (req as unknown as { rawBody?: string }).rawBody ?? JSON.stringify(req.body ?? {});
      const timestamp = String(req.headers['x-webhook-timestamp'] ?? '');
      const signature = String(req.headers['x-webhook-signature'] ?? '');
      const result = await service.handleCashfreePayoutWebhook(
        rawBody,
        timestamp,
        signature
      );
      res.json(result);
    })
  );

  return router;
}

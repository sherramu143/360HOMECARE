import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import type { QuotesService } from './quotes.service.js';
import {
  acceptQuoteSchema,
  createQuoteSchema,
  partnerQuoteSchema,
} from './quotes.validation.js';

export function createQuotesRouter(service: QuotesService): Router {
  const router = Router();

  router.post(
    '/quotes',
    asyncHandler(async (req, res) => {
      const body = createQuoteSchema.parse(req.body);
      const result = await service.createQuoteRequest(req.user!, body);
      res.status(201).json(result);
    })
  );

  router.post(
    '/quotes/:id/accept',
    asyncHandler(async (req, res) => {
      const { offerId } = acceptQuoteSchema.parse(req.body);
      const result = await service.acceptOffer(req.user!, String(req.params.id), offerId);
      res.status(201).json(result);
    })
  );

  router.post(
    '/quotes/:id/offer',
    asyncHandler(async (req, res) => {
      const body = partnerQuoteSchema.parse(req.body);
      const result = await service.submitPartnerOffer(req.user!, String(req.params.id), body);
      res.status(201).json(result);
    })
  );

  return router;
}

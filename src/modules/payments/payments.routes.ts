import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import type { PaymentsService } from './payments.service.js';
import { createPaymentOrderSchema, verifyPaymentSchema } from './payments.validation.js';

export function createPaymentsRouter(service: PaymentsService): Router {
  const router = Router();

  router.post(
    '/payments/create-order',
    asyncHandler(async (req, res) => {
      const body = createPaymentOrderSchema.parse(req.body);
      const result = await service.createOrder(req.user!, body);
      res.status(201).json(result);
    })
  );

  router.post(
    '/payments/verify',
    asyncHandler(async (req, res) => {
      const body = verifyPaymentSchema.parse(req.body);
      const result = await service.verifyPayment(req.user!, body);
      res.json(result);
    })
  );

  router.get(
    '/payments/cashfree/status/:orderId',
    asyncHandler(async (req, res) => {
      const result = await service.verifyCashfreeOrderStatus(
        req.user!,
        String(req.params.orderId)
      );
      res.json(result);
    })
  );

  return router;
}

export function createCashfreePgWebhookRouter(service: PaymentsService): Router {
  const router = Router();

  router.post(
    '/payments/cashfree/webhook',
    asyncHandler(async (req, res) => {
      const rawBody =
        (req as unknown as { rawBody?: string }).rawBody ?? JSON.stringify(req.body ?? {});
      const timestamp = String(req.headers['x-webhook-timestamp'] ?? '');
      const signature = String(req.headers['x-webhook-signature'] ?? '');
      const result = await service.handleCashfreePgWebhook(
        rawBody,
        timestamp,
        signature
      );
      res.json(result);
    })
  );

  return router;
}

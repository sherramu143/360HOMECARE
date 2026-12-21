import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import type { OrdersService } from './orders.service.js';
import { createOrderSchema } from './orders.validation.js';

export function createOrdersRouter(service: OrdersService): Router {
  const router = Router();

  router.get(
    '/orders',
    asyncHandler(async (_req, res) => {
      const result = await service.listOrders();
      res.json(result);
    })
  );

  router.post(
    '/orders',
    asyncHandler(async (req, res) => {
      const body = createOrderSchema.parse(req.body);
      const result = await service.createOrder(req.user!, body);
      res.status(201).json(result);
    })
  );

  return router;
}

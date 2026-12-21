import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import type { OrdersService } from './orders.service.js';
import { createOrderSchema, updateOrderStatusSchema } from './orders.validation.js';

export function createOrdersRouter(service: OrdersService): Router {
  const router = Router();

  router.get(
    '/orders',
    asyncHandler(async (req, res) => {
      const result = await service.listOrders(req.user!);
      res.json(result);
    })
  );

  router.get(
    '/businesses/me/orders',
    asyncHandler(async (req, res) => {
      const result = await service.listMyBusinessOrders(req.user!);
      res.json(result);
    })
  );

  router.patch(
    '/orders/:id/status',
    asyncHandler(async (req, res) => {
      const { status } = updateOrderStatusSchema.parse(req.body);
      const result = await service.updateOrderStatus(req.user!, String(req.params.id), status);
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

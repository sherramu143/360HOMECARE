import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import type { StateService } from './state.service.js';
import { createAddressSchema, planSchema, profileSchema } from './state.validation.js';

export function createStateRouter(service: StateService): Router {
  const router = Router();

  router.get(
    '/state',
    asyncHandler(async (req, res) => {
      const state = await service.getState(req.user!);
      res.json(state);
    })
  );

  router.put(
    '/profile',
    asyncHandler(async (req, res) => {
      const body = profileSchema.parse(req.body);
      const state = await service.updateProfile(req.user!, body);
      res.json(state);
    })
  );

  router.put(
    '/plans/subscribe',
    asyncHandler(async (req, res) => {
      const { planId } = planSchema.parse(req.body);
      const state = await service.subscribePlan(req.user!, planId);
      res.json(state);
    })
  );

  router.get(
    '/addresses',
    asyncHandler(async (req, res) => {
      const addresses = await service.listAddresses(req.user!.sub);
      res.json({ addresses });
    })
  );

  router.post(
    '/addresses',
    asyncHandler(async (req, res) => {
      const body = createAddressSchema.parse(req.body);
      const address = await service.addAddress(req.user!.sub, body);
      res.status(201).json({ address });
    })
  );

  router.delete(
    '/addresses/:id',
    asyncHandler(async (req, res) => {
      await service.deleteAddress(String(req.params.id), req.user!.sub);
      res.json({ deleted: true });
    })
  );

  router.post(
    '/reset',
    asyncHandler(async (req, res) => {
      const state = await service.resetSeedData(req.user!);
      res.json(state);
    })
  );

  return router;
}

import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import type { AppliancesService } from './appliances.service.js';
import { addApplianceSchema } from './appliances.validation.js';

export function createAppliancesRouter(service: AppliancesService): Router {
  const router = Router();

  router.post(
    '/appliances',
    asyncHandler(async (req, res) => {
      const body = addApplianceSchema.parse(req.body);
      const result = await service.addAppliance(req.user!, body);
      res.status(201).json(result);
    })
  );

  router.delete(
    '/appliances/:id',
    asyncHandler(async (req, res) => {
      const result = await service.deleteAppliance(req.user!, String(req.params.id));
      res.json(result);
    })
  );

  return router;
}

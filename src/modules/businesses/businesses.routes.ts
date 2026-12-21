import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import type { BusinessesRepository } from './businesses.repository.js';

export function createBusinessesRouter(repo: BusinessesRepository): Router {
  const router = Router();

  router.get(
    '/businesses',
    asyncHandler(async (req, res) => {
      const area = typeof req.query.area === 'string' ? req.query.area : undefined;
      const maxDistRaw =
        typeof req.query.maxDistanceKm === 'string'
          ? Number(req.query.maxDistanceKm)
          : undefined;
      const data = await repo.listBusinessesAndProducts({
        area,
        maxDistanceKm:
          typeof maxDistRaw === 'number' && !Number.isNaN(maxDistRaw)
            ? maxDistRaw
            : undefined,
      });
      res.json(data);
    })
  );

  return router;
}

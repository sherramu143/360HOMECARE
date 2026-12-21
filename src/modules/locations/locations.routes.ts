import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { BadRequestError } from '../../utils/errors.js';
import type { LocationsService } from './locations.service.js';

export function createLocationsRouter(service: LocationsService): Router {
  const router = Router();

  router.get(
    '/locations/search',
    asyncHandler(async (req, res) => {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const locations = await service.search(q);
      res.json({ locations });
    })
  );

  router.get(
    '/locations/reverse',
    asyncHandler(async (req, res) => {
      const lat = Number(req.query.lat);
      const lon = Number(req.query.lon);
      if (Number.isNaN(lat) || Number.isNaN(lon)) {
        throw new BadRequestError('Valid lat and lon coordinates required');
      }
      const result = await service.reverseGeocode(lat, lon);
      res.json(result);
    })
  );

  router.get(
    '/locations/nearby',
    asyncHandler(async (req, res) => {
      const area = typeof req.query.area === 'string' ? req.query.area : undefined;
      const lat =
        req.query.lat !== undefined && String(req.query.lat).trim().length > 0
          ? Number(req.query.lat)
          : undefined;
      const lon =
        req.query.lon !== undefined && String(req.query.lon).trim().length > 0
          ? Number(req.query.lon)
          : undefined;
      const radiusKm =
        req.query.radiusKm !== undefined && String(req.query.radiusKm).trim().length > 0
          ? Number(req.query.radiusKm)
          : undefined;

      if ((lat !== undefined && Number.isNaN(lat)) || (lon !== undefined && Number.isNaN(lon))) {
        throw new BadRequestError('lat and lon must be valid numbers when provided');
      }
      if (radiusKm !== undefined && (Number.isNaN(radiusKm) || radiusKm <= 0)) {
        throw new BadRequestError('radiusKm must be a positive number');
      }

      const result = await service.findNearby({ area, lat, lon, radiusKm });
      res.json(result);
    })
  );

  return router;
}

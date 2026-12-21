import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import type { ShowcaseService } from './showcase.service.js';
import { createShowcaseSchema } from './showcase.validation.js';

export function createShowcaseRouter(service: ShowcaseService): Router {
  const router = Router();

  router.get(
    '/showcase/me',
    asyncHandler(async (req, res) => {
      const category =
        typeof req.query.category === 'string' ? req.query.category : undefined;
      const result = await service.listMyPosts(req.user!, { category });
      res.json(result);
    })
  );

  router.get(
    '/showcase',
    asyncHandler(async (req, res) => {
      const filters = {
        category: typeof req.query.category === 'string' ? req.query.category : undefined,
        businessId: typeof req.query.businessId === 'string' ? req.query.businessId : undefined,
        businessName:
          typeof req.query.businessName === 'string' ? req.query.businessName : undefined,
        authorPhone:
          typeof req.query.authorPhone === 'string' ? req.query.authorPhone : undefined,
        area: typeof req.query.area === 'string' ? req.query.area : undefined,
      };
      const result = await service.listPosts(filters);
      res.json(result);
    })
  );

  router.post(
    '/showcase',
    asyncHandler(async (req, res) => {
      const body = createShowcaseSchema.parse(req.body);
      const result = await service.createPost(req.user!, body);
      res.status(201).json(result);
    })
  );

  router.post(
    '/showcase/:id/like',
    asyncHandler(async (req, res) => {
      const result = await service.likePost(String(req.params.id));
      res.json(result);
    })
  );

  router.delete(
    '/showcase/:id',
    asyncHandler(async (req, res) => {
      const result = await service.deletePost(req.user!, String(req.params.id));
      res.json(result);
    })
  );

  return router;
}

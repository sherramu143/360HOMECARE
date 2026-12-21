import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import type { UploadsService } from './uploads.service.js';
import { uploadMediaSchema } from './uploads.validation.js';

export function createUploadsRouter(service: UploadsService): Router {
  const router = Router();

  router.post(
    '/uploads',
    asyncHandler(async (req, res) => {
      const body = uploadMediaSchema.parse(req.body);
      const result = await service.uploadMedia(req.user!, body);
      res.status(201).json(result);
    })
  );

  return router;
}

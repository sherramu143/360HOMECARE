import { Router, type RequestHandler } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import type { AuthService } from './auth.service.js';
import { requestOtpSchema, verifyOtpSchema } from './auth.validation.js';

export function createPublicAuthRouter(
  service: AuthService,
  authLimiter: RequestHandler
): Router {
  const router = Router();

  router.post(
    '/auth/request-otp',
    authLimiter,
    asyncHandler(async (req, res) => {
      const body = requestOtpSchema.parse(req.body);
      const result = await service.requestOtp(body);
      res.json(result);
    })
  );

  router.post(
    '/auth/verify-otp',
    authLimiter,
    asyncHandler(async (req, res) => {
      const body = verifyOtpSchema.parse(req.body);
      const result = await service.verifyOtp(body);
      res.json(result);
    })
  );

  return router;
}

export function createProtectedAuthRouter(): Router {
  const router = Router();

  router.get('/auth/me', (req, res) => {
    res.json({ user: req.user });
  });

  return router;
}

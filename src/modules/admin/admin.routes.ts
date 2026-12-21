import { Router } from 'express';
import { requireRole } from '../../middleware/authorize.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import type { AdminService } from './admin.service.js';
import { kycUpdateSchema } from './admin.validation.js';

export function createAdminRouter(service: AdminService): Router {
  const router = Router();
  router.use('/admin', requireRole('admin'));

  router.get(
    '/admin/analytics',
    asyncHandler(async (_req, res) => {
      const result = await service.getAnalytics();
      res.json(result);
    })
  );

  router.get(
    '/admin/partners',
    asyncHandler(async (_req, res) => {
      const result = await service.listPartners();
      res.json(result);
    })
  );

  router.patch(
    '/admin/partners/:id/kyc',
    asyncHandler(async (req, res) => {
      const { status } = kycUpdateSchema.parse(req.body);
      const result = await service.updatePartnerKyc(
        req.user!,
        String(req.params.id),
        status
      );
      res.json(result);
    })
  );

  router.get(
    '/admin/audit-logs',
    asyncHandler(async (_req, res) => {
      const result = await service.getAuditLogs(40);
      res.json(result);
    })
  );

  return router;
}

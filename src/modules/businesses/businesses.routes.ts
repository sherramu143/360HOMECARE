import { Router } from 'express';
import { requireRole } from '../../middleware/authorize.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../utils/errors.js';
import { validateGovIdFormat } from '../../utils/security.js';
import type { AuditService } from '../audit/audit.service.js';
import type { BusinessesRepository } from './businesses.repository.js';
import {
  addProductSchema,
  businessKycSchema,
  registerBusinessSchema,
} from './businesses.validation.js';

export function createBusinessesRouter(
  repo: BusinessesRepository,
  audit?: AuditService
): Router {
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

  router.get(
    '/businesses/me',
    asyncHandler(async (req, res) => {
      const mine = await repo.findByOwner(req.user!.sub, req.user!.phone);
      res.json({
        business: mine?.business ?? null,
        products: mine?.products ?? [],
      });
    })
  );

  router.post(
    '/businesses/register',
    asyncHandler(async (req, res) => {
      const body = registerBusinessSchema.parse(req.body);
      if (!validateGovIdFormat(body.govIdType, body.idProofNumber)) {
        throw new BadRequestError(
          `Invalid ${body.govIdType.replace('_', ' ')} ID number format`
        );
      }

      const business = await repo.registerBusiness(req.user!.sub, body);
      await audit?.log(
        req.user!.phone,
        req.user!.role,
        'BUSINESS_REGISTERED_PENDING_KYC',
        business.id,
        `${business.name} · ${business.category}`
      );
      res.status(201).json({ business, products: [] });
    })
  );

  router.post(
    '/businesses/:id/products',
    asyncHandler(async (req, res) => {
      const bizId = String(req.params.id);
      const business = await repo.findById(bizId);
      if (!business) {
        throw new NotFoundError('Business not found');
      }
      if (
        req.user!.role !== 'admin' &&
        business.ownerUserId &&
        business.ownerUserId !== req.user!.sub
      ) {
        throw new ForbiddenError('Not authorized to add products to this business');
      }

      const body = addProductSchema.parse(req.body);
      const product = await repo.addProduct(
        business.id,
        business.name,
        business.category,
        body
      );
      await audit?.log(
        req.user!.phone,
        req.user!.role,
        'BUSINESS_PRODUCT_ADDED',
        product.id,
        `${business.name} · Rs ${product.price}`
      );
      res.status(201).json({ product });
    })
  );

  router.get(
    '/admin/businesses',
    requireRole('admin'),
    asyncHandler(async (_req, res) => {
      const businesses = await repo.listAllForAdmin();
      res.json({ businesses });
    })
  );

  router.patch(
    '/admin/businesses/:id/kyc',
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const { status } = businessKycSchema.parse(req.body);
      const updated = await repo.updateKyc(String(req.params.id), status);
      if (!updated) {
        throw new NotFoundError('Business not found');
      }
      await audit?.log(
        req.user!.phone,
        'admin',
        `BUSINESS_KYC_${status.toUpperCase()}`,
        updated.id,
        `Business ${updated.name} marked ${status}`
      );
      res.json({ business: updated });
    })
  );

  return router;
}

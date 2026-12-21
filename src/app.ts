import fs from 'node:fs';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';

import type { DbClient } from './config/database.js';
import { resolveUploadsDir } from './config/env.js';
import { requireAuth } from './middleware/authenticate.js';
import { errorHandler } from './middleware/errorHandler.js';
import { createRateLimiter } from './middleware/rateLimiter.js';

import { AdminRepository } from './modules/admin/admin.repository.js';
import { createAdminRouter } from './modules/admin/admin.routes.js';
import { AdminService } from './modules/admin/admin.service.js';
import { AppliancesRepository } from './modules/appliances/appliances.repository.js';
import { createAppliancesRouter } from './modules/appliances/appliances.routes.js';
import { AppliancesService } from './modules/appliances/appliances.service.js';
import { AuditRepository } from './modules/audit/audit.repository.js';
import { AuditService } from './modules/audit/audit.service.js';
import { AuthRepository } from './modules/auth/auth.repository.js';
import {
  createProtectedAuthRouter,
  createPublicAuthRouter,
} from './modules/auth/auth.routes.js';
import { AuthService } from './modules/auth/auth.service.js';
import { BookingsRepository } from './modules/bookings/bookings.repository.js';
import { createBookingsRouter } from './modules/bookings/bookings.routes.js';
import { BookingsService } from './modules/bookings/bookings.service.js';
import { BusinessesRepository } from './modules/businesses/businesses.repository.js';
import { createBusinessesRouter } from './modules/businesses/businesses.routes.js';
import { ChatRepository } from './modules/chat/chat.repository.js';
import { createChatRouter } from './modules/chat/chat.routes.js';
import { ChatService } from './modules/chat/chat.service.js';
import { createHealthRouter } from './modules/health/health.routes.js';
import { createLocationsRouter } from './modules/locations/locations.routes.js';
import { LocationsService } from './modules/locations/locations.service.js';
import { OrdersRepository } from './modules/orders/orders.repository.js';
import { createOrdersRouter } from './modules/orders/orders.routes.js';
import { OrdersService } from './modules/orders/orders.service.js';
import { PartnersRepository } from './modules/partners/partners.repository.js';
import {
  createCashfreePayoutWebhookRouter,
  createPartnersRouter,
} from './modules/partners/partners.routes.js';
import { PartnersService } from './modules/partners/partners.service.js';
import { CashfreeClient } from './modules/payments/cashfree.client.js';
import { PaymentsRepository } from './modules/payments/payments.repository.js';
import {
  createCashfreePgWebhookRouter,
  createPaymentsRouter,
} from './modules/payments/payments.routes.js';
import { PaymentsService } from './modules/payments/payments.service.js';
import { QuotesRepository } from './modules/quotes/quotes.repository.js';
import { createQuotesRouter } from './modules/quotes/quotes.routes.js';
import { QuotesService } from './modules/quotes/quotes.service.js';
import { ShowcaseRepository } from './modules/showcase/showcase.repository.js';
import { createShowcaseRouter } from './modules/showcase/showcase.routes.js';
import { ShowcaseService } from './modules/showcase/showcase.service.js';
import { StateRepository } from './modules/state/state.repository.js';
import { createStateRouter } from './modules/state/state.routes.js';
import { StateService } from './modules/state/state.service.js';
import { createUploadsRouter } from './modules/uploads/uploads.routes.js';
import { UploadsService } from './modules/uploads/uploads.service.js';

export interface CreateAppOptions {
  uploadsDir?: string;
  corsOrigin?: string;
}

export function createApp(db: DbClient, options: CreateAppOptions = {}): Express {
  const app = express();
  const uploadsDir = options.uploadsDir ?? resolveUploadsDir();
  fs.mkdirSync(uploadsDir, { recursive: true });

  app.disable('x-powered-by');

  const corsRaw = options.corsOrigin ?? process.env.CORS_ORIGIN ?? '';
  const allowedOrigins = corsRaw
    ? corsRaw.split(',').map((s) => s.trim()).filter(Boolean)
    : true;

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use(cors({ origin: allowedOrigins }));
  app.use('/uploads', express.static(uploadsDir));
  app.use('/api/uploads', express.json({ limit: '16mb' }));
  app.use('/api/v1/uploads', express.json({ limit: '16mb' }));
  app.use(
    express.json({
      limit: '4mb',
      verify: (req, _res, buf) => {
        (req as unknown as { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    })
  );

  // Support both /api/v1/* and /api/* seamlessly
  app.use((req, _res, next) => {
    if (req.url.startsWith('/api/v1/')) {
      req.url = '/api/' + req.url.slice('/api/v1/'.length);
    }
    next();
  });

  // Compose Repositories
  const auditRepo = new AuditRepository(db);
  const stateRepo = new StateRepository(db);
  const authRepo = new AuthRepository(db);
  const bookingsRepo = new BookingsRepository(db);
  const quotesRepo = new QuotesRepository(db);
  const appliancesRepo = new AppliancesRepository(db);
  const partnersRepo = new PartnersRepository(db);
  const paymentsRepo = new PaymentsRepository(db);
  const businessesRepo = new BusinessesRepository(db);
  const ordersRepo = new OrdersRepository(db);
  const chatRepo = new ChatRepository(db);
  const showcaseRepo = new ShowcaseRepository(db);
  const adminRepo = new AdminRepository(db);

  // Compose Services
  const auditService = new AuditService(auditRepo);
  const stateService = new StateService(stateRepo, auditService);
  const authService = new AuthService(authRepo, auditService, stateService);
  const locationsService = new LocationsService(db);
  const bookingsService = new BookingsService(bookingsRepo, auditService, stateService);
  const quotesService = new QuotesService(quotesRepo, stateService);
  const appliancesService = new AppliancesService(appliancesRepo, stateService);
  const cashfreeClient = new CashfreeClient();
  const partnersService = new PartnersService(
    partnersRepo,
    auditService,
    stateService,
    cashfreeClient
  );
  const paymentsService = new PaymentsService(
    paymentsRepo,
    auditService,
    stateService,
    cashfreeClient
  );
  const ordersService = new OrdersService(ordersRepo, auditService);
  const chatService = new ChatService(chatRepo);
  const uploadsService = new UploadsService(uploadsDir, auditService);
  const showcaseService = new ShowcaseService(showcaseRepo, auditService);
  const adminService = new AdminService(adminRepo, partnersRepo, auditService, stateService);

  // Rate limiters
  const authLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 30 });
  const payoutLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 10 });
  const apiLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 180 });

  // Public API routes
  app.use('/api', createHealthRouter(db));
  app.use('/api', createLocationsRouter(locationsService));
  app.use('/api', createPublicAuthRouter(authService, authLimiter));
  app.use('/api', createCashfreePgWebhookRouter(paymentsService));
  app.use('/api', createCashfreePayoutWebhookRouter(partnersService));

  // Protected API routes (Bearer JWT required)
  app.use('/api', apiLimiter, requireAuth);
  app.use('/api', createProtectedAuthRouter());
  app.use('/api', createStateRouter(stateService));
  app.use('/api', createBookingsRouter(bookingsService));
  app.use('/api', createQuotesRouter(quotesService));
  app.use('/api', createAppliancesRouter(appliancesService));
  app.use('/api', createPartnersRouter(partnersService, payoutLimiter));
  app.use('/api', createPaymentsRouter(paymentsService));
  app.use('/api', createBusinessesRouter(businessesRepo, auditService));
  app.use('/api', createOrdersRouter(ordersService));
  app.use('/api', createChatRouter(chatService));
  app.use('/api', createUploadsRouter(uploadsService));
  app.use('/api', createShowcaseRouter(showcaseService));
  app.use('/api', createAdminRouter(adminService));

  // Centralized error handler
  app.use(errorHandler);

  return app;
}

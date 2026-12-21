import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import type { QueryResultRow } from 'pg';

import { createApp } from '../app.js';
import { type DbClient, initDatabaseSchema } from '../config/database.js';
import { seedDatabase } from '../db/seed.js';

function createPgliteDbClient(pg: PGlite): DbClient {
  const client: DbClient = {
    async query<T extends QueryResultRow = Record<string, unknown>>(
      text: string,
      params?: unknown[]
    ) {
      const res = await pg.query<T>(text, params);
      return {
        rows: res.rows,
        rowCount: res.affectedRows ?? res.rows.length,
      };
    },
    async exec(sql: string) {
      await pg.exec(sql);
    },
    async withTransaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
      return pg.transaction(async (pgTx) => {
        const txClient: DbClient = {
          async query<R extends QueryResultRow = Record<string, unknown>>(
            text: string,
            params?: unknown[]
          ) {
            const res = await pgTx.query<R>(text, params);
            return {
              rows: res.rows,
              rowCount: res.affectedRows ?? res.rows.length,
            };
          },
          async withTransaction<U>(inner: (innerTx: DbClient) => Promise<U>): Promise<U> {
            return inner(txClient);
          },
          async close() {
            // Managed by outer transaction
          },
        };
        return fn(txClient);
      });
    },
    async close() {
      await pg.close();
    },
  };
  return client;
}

describe('Nearby360 Modular PostgreSQL Backend API', () => {
  let db: DbClient;
  let baseUrl: string;
  let uploadsDir: string;
  let server: ReturnType<ReturnType<typeof createApp>['listen']>;
  let customerToken: string;
  let adminToken: string;

  async function loginAs(
    phone: string,
    role: 'customer' | 'partner' | 'admin'
  ): Promise<string> {
    const otpRes = await fetch(`${baseUrl}/api/auth/request-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, role }),
    });
    assert.equal(otpRes.status, 200);
    const { devOtp } = (await otpRes.json()) as { devOtp: string };
    assert.equal(devOtp.length, 6);

    const verRes = await fetch(`${baseUrl}/api/auth/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, otp: devOtp, role }),
    });
    assert.equal(verRes.status, 200);
    const verData = (await verRes.json()) as { token: string };
    return verData.token;
  }

  const authHeaders = (token: string) => ({
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  });

  before(async () => {
    const pg = new PGlite();
    db = createPgliteDbClient(pg);
    await initDatabaseSchema(db);
    await seedDatabase(db);

    uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nearby360-uploads-'));
    const app = createApp(db, { uploadsDir });
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    customerToken = await loginAs('9848044112', 'customer');
    adminToken = await loginAs('9848000001', 'admin');
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
    fs.rmSync(uploadsDir, { recursive: true, force: true });
  });

  it('serves health and catalog publicly and blocks unauthenticated protected routes with 401', async () => {
    const health = await fetch(`${baseUrl}/api/health`);
    assert.equal(health.status, 200);
    const healthData = (await health.json()) as { status: string; database: string };
    assert.equal(healthData.status, 'ok');
    assert.equal(healthData.database, 'postgresql');

    const catRes = await fetch(`${baseUrl}/api/catalog`);
    assert.equal(catRes.status, 200);
    const catData = (await catRes.json()) as {
      categories: unknown[];
      serviceGroups: { subcategories: string[] }[];
      services: unknown[];
      carePlans: unknown[];
      marketplaceCategories: unknown[];
      technicians: unknown[];
      localities: string[];
    };
    assert.equal(catData.categories.length, 6);
    assert.equal(catData.serviceGroups.length, 27);
    assert.equal(catData.services.length, 10);
    assert.equal(catData.carePlans.length, 3);
    assert.equal(catData.marketplaceCategories.length, 3);
    assert.ok(catData.technicians.length >= 5);
    assert.ok(catData.localities.length >= 5);

    const res = await fetch(`${baseUrl}/api/state`);
    assert.equal(res.status, 401);

    const badTokenRes = await fetch(`${baseUrl}/api/state`, {
      headers: { Authorization: 'Bearer invalid.jwt.token' },
    });
    assert.equal(badTokenRes.status, 401);
  });

  it('rejects wrong OTP codes with 401', async () => {
    await fetch(`${baseUrl}/api/auth/request-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '9848099999', role: 'customer' }),
    });
    const bad = await fetch(`${baseUrl}/api/auth/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '9848099999', otp: '000000', role: 'customer' }),
    });
    assert.equal(bad.status, 401);
  });

  it('enforces RBAC: blocks customer from admin KYC routes with 403', async () => {
    const forbidden = await fetch(`${baseUrl}/api/admin/partners`, {
      headers: authHeaders(customerToken),
    });
    assert.equal(forbidden.status, 403);

    const allowed = await fetch(`${baseUrl}/api/admin/partners`, {
      headers: authHeaders(adminToken),
    });
    assert.equal(allowed.status, 200);
  });

  it('rejects invalid Gov ID formats and missing document proof with 400', async () => {
    const basePayload = {
      name: 'Invalid KYC Partner',
      phone: '+91 98480 77665',
      area: 'KPHB Phase 2, Hyderabad',
      specialty: ['ac'],
      experienceYears: 4,
      warrantyDays: 30,
      languages: ['Telugu', 'Hindi'],
    };

    const badAadhaar = await fetch(`${baseUrl}/api/partners/register`, {
      method: 'POST',
      headers: authHeaders(customerToken),
      body: JSON.stringify({
        ...basePayload,
        govIdType: 'aadhaar',
        idProofNumber: '1234 5678',
        govIdDocUri: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
        govIdDocName: 'aadhaar.jpg',
      }),
    });
    assert.equal(badAadhaar.status, 400);

    const badPan = await fetch(`${baseUrl}/api/partners/register`, {
      method: 'POST',
      headers: authHeaders(customerToken),
      body: JSON.stringify({
        ...basePayload,
        govIdType: 'pan',
        idProofNumber: 'INVALID123',
        govIdDocUri: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
        govIdDocName: 'pan.jpg',
      }),
    });
    assert.equal(badPan.status, 400);

    const missingDoc = await fetch(`${baseUrl}/api/partners/register`, {
      method: 'POST',
      headers: authHeaders(customerToken),
      body: JSON.stringify({
        ...basePayload,
        govIdType: 'aadhaar',
        idProofNumber: '1234 5678 4821',
        govIdDocName: 'aadhaar.jpg',
      }),
    });
    assert.equal(missingDoc.status, 400);
  });

  it('masks partner ID proof, holds partner in pending KYC, and publishes on admin approval', async () => {
    const sampleDocUri = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/';
    const regRes = await fetch(`${baseUrl}/api/partners/register`, {
      method: 'POST',
      headers: authHeaders(customerToken),
      body: JSON.stringify({
        name: 'Kiran AC Experts',
        phone: '+91 98480 99887',
        area: 'KPHB Phase 4–9, Hyderabad',
        specialty: ['ac', 'electrical'],
        experienceYears: 7,
        govIdType: 'aadhaar',
        idProofNumber: '1234 5678 4821',
        govIdDocUri: sampleDocUri,
        govIdDocName: 'kiran_aadhaar_front.jpg',
        warrantyDays: 45,
        languages: ['Telugu', 'Hindi', 'English'],
      }),
    });
    assert.equal(regRes.status, 201);
    const regData = (await regRes.json()) as {
      partner: {
        id: string;
        kycStatus: string;
        govIdType: string;
        idProofMasked: string;
        govIdDocUri: string;
        govIdDocName: string;
      };
      state: { technicians: Record<string, unknown>[] };
    };
    assert.equal(regData.partner.kycStatus, 'pending');
    assert.equal(regData.partner.idProofMasked, 'XXXX-XXXX-4821');
    assert.equal(
      regData.state.technicians.some((t) => t.id === regData.partner.id),
      false
    );

    const approveRes = await fetch(
      `${baseUrl}/api/admin/partners/${regData.partner.id}/kyc`,
      {
        method: 'PATCH',
        headers: authHeaders(adminToken),
        body: JSON.stringify({ status: 'approved' }),
      }
    );
    assert.equal(approveRes.status, 200);
    const appData = (await approveRes.json()) as {
      state: { technicians: Record<string, unknown>[] };
    };
    assert.equal(
      appData.state.technicians.some((t) => t.id === regData.partner.id),
      true
    );

    const stateRes = await fetch(`${baseUrl}/api/state`, {
      headers: authHeaders(customerToken),
    });
    const stateData = (await stateRes.json()) as {
      technicians: Record<string, unknown>[];
    };
    const published = stateData.technicians.find((t) => t.id === regData.partner.id);
    assert.ok(published);
    assert.equal('idProofMasked' in published, false);
    assert.equal('govIdDocUri' in published, false);
  });

  it('rejects forged payment signatures and activates plan on valid HMAC-SHA256 verification', async () => {
    const orderRes = await fetch(`${baseUrl}/api/payments/create-order`, {
      method: 'POST',
      headers: authHeaders(customerToken),
      body: JSON.stringify({ itemType: 'plan', itemId: 'plan-villa' }),
    });
    assert.equal(orderRes.status, 201);
    const { order, sandboxPayment } = (await orderRes.json()) as {
      order: { orderId: string; amount: number };
      sandboxPayment: { paymentId: string; signature: string };
    };
    assert.equal(order.amount, 6999);

    const forged = await fetch(`${baseUrl}/api/payments/verify`, {
      method: 'POST',
      headers: authHeaders(customerToken),
      body: JSON.stringify({
        orderId: order.orderId,
        paymentId: sandboxPayment.paymentId,
        signature: '0'.repeat(64),
      }),
    });
    assert.equal(forged.status, 400);

    const verified = await fetch(`${baseUrl}/api/payments/verify`, {
      method: 'POST',
      headers: authHeaders(customerToken),
      body: JSON.stringify({
        orderId: order.orderId,
        paymentId: sandboxPayment.paymentId,
        signature: sandboxPayment.signature,
      }),
    });
    assert.equal(verified.status, 200);
    const verData = (await verified.json()) as {
      state: { activePlanId: string };
    };
    assert.equal(verData.state.activePlanId, 'plan-villa');
  });

  it('completes booking lifecycle with plan discount, atomic slot lock (409), and audit logs', async () => {
    const bookRes = await fetch(`${baseUrl}/api/bookings`, {
      method: 'POST',
      headers: authHeaders(customerToken),
      body: JSON.stringify({
        serviceId: 'ac-jet-service',
        technicianId: 'tech-ramesh',
        dateLabel: 'Today',
        timeSlot: '11:00 AM – 12:30 PM',
        address: 'Flat 302, Sri Sai Residency, KPHB Phase 3',
      }),
    });
    assert.equal(bookRes.status, 201);
    const { booking } = (await bookRes.json()) as {
      booking: { id: string; price: number };
    };
    // Villa Pro (20% off 599 -> 479)
    assert.equal(booking.price, 479);

    // Duplicate active slot returns 409 Conflict
    const dupRes = await fetch(`${baseUrl}/api/v1/bookings`, {
      method: 'POST',
      headers: authHeaders(customerToken),
      body: JSON.stringify({
        serviceId: 'ac-jet-service',
        technicianId: 'tech-ramesh',
        dateLabel: 'Today',
        timeSlot: '11:00 AM – 12:30 PM',
        address: 'Flat 302, Sri Sai Residency, KPHB Phase 3',
      }),
    });
    assert.equal(dupRes.status, 409);

    const logsRes = await fetch(`${baseUrl}/api/admin/audit-logs`, {
      headers: authHeaders(adminToken),
    });
    assert.equal(logsRes.status, 200);
    const { logs } = (await logsRes.json()) as { logs: { action: string }[] };
    assert.ok(logs.some((l) => l.action === 'BOOKING_CREATED'));
    assert.ok(logs.some((l) => l.action === 'PAYMENT_VERIFIED'));
    assert.ok(logs.some((l) => l.action === 'PARTNER_KYC_APPROVED'));
  });

  it('supports /api/v1 businesses, orders, chat, addresses, uploads, showcase & admin analytics', async () => {
    // 1. Businesses & products
    const bizRes = await fetch(`${baseUrl}/api/v1/businesses`, {
      headers: authHeaders(customerToken),
    });
    assert.equal(bizRes.status, 200);
    const bizData = (await bizRes.json()) as {
      businesses: unknown[];
      products: { id: string; price: number }[];
    };
    assert.ok(bizData.businesses.length >= 3);
    assert.ok(bizData.products.length >= 4);

    // 2. Product order
    const ordRes = await fetch(`${baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: authHeaders(customerToken),
      body: JSON.stringify({
        address: 'Flat 302, Sri Sai Residency, KPHB Phase 3',
        paymentMethod: 'UPI',
        items: [{ productId: bizData.products[0].id, quantity: 2 }],
      }),
    });
    assert.equal(ordRes.status, 201);
    const ordData = (await ordRes.json()) as {
      order: { id: string; totalAmount: number };
    };
    assert.equal(ordData.order.totalAmount, bizData.products[0].price * 2);

    // 3. Chat
    const sendRes = await fetch(`${baseUrl}/api/v1/chat/tech-ramesh`, {
      method: 'POST',
      headers: authHeaders(customerToken),
      body: JSON.stringify({ body: 'Please bring a 16A socket too' }),
    });
    assert.equal(sendRes.status, 201);
    const chatRes = await fetch(`${baseUrl}/api/v1/chat/tech-ramesh`, {
      headers: authHeaders(customerToken),
    });
    const chatData = (await chatRes.json()) as { messages: { body: string }[] };
    assert.ok(chatData.messages.some((m) => m.body.includes('16A socket')));

    // 4. User addresses (user_addresses table)
    const addrRes = await fetch(`${baseUrl}/api/v1/addresses`, {
      method: 'POST',
      headers: authHeaders(customerToken),
      body: JSON.stringify({
        label: 'Office',
        locality: 'Madhapur, Hyderabad',
        fullAddress: 'Plot 42, Hi-Tech City Road, Madhapur',
        isDefault: true,
      }),
    });
    assert.equal(addrRes.status, 201);

    // 5. Upload & Showcase
    const partnerToken = await loginAs('9848099887', 'partner');
    const uploadRes = await fetch(`${baseUrl}/api/v1/uploads`, {
      method: 'POST',
      headers: authHeaders(partnerToken),
      body: JSON.stringify({
        fileName: 'marigold-stage.png',
        mimeType: 'image/png',
        base64:
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      }),
    });
    assert.equal(uploadRes.status, 201);
    const upData = (await uploadRes.json()) as { url: string };

    const postRes = await fetch(`${baseUrl}/api/v1/showcase`, {
      method: 'POST',
      headers: authHeaders(partnerToken),
      body: JSON.stringify({
        businessId: 'biz-lotus-decor',
        partnerName: 'Lotus Decor Team',
        businessName: 'Sri Lotus Flower Decors',
        category: 'Flower & Event Decor',
        area: 'KPHB Phase 2',
        title: 'Marigold & Jasmine Mandap Arch',
        caption: 'Fresh flower arch setup for haldi & housewarming ceremonies.',
        mediaType: 'image',
        mediaUri: upData.url,
        startingPrice: 3999,
      }),
    });
    assert.equal(postRes.status, 201);
    const created = (await postRes.json()) as { post: { id: string } };

    const likeRes = await fetch(`${baseUrl}/api/v1/showcase/${created.post.id}/like`, {
      method: 'POST',
      headers: authHeaders(customerToken),
    });
    assert.equal(likeRes.status, 200);
    const liked = (await likeRes.json()) as { post: { likesCount: number } };
    assert.equal(liked.post.likesCount, 1);

    // 6. Admin Analytics
    const anaRes = await fetch(`${baseUrl}/api/v1/admin/analytics`, {
      headers: authHeaders(adminToken),
    });
    assert.equal(anaRes.status, 200);
    const anaData = (await anaRes.json()) as {
      analytics: { totalOrders: number; totalRevenue: number };
    };
    assert.ok(anaData.analytics.totalOrders >= 1);
    assert.ok(anaData.analytics.totalRevenue > 0);
  });

  it('supports location-wise filtering across businesses, showcase, and nearby discovery', async () => {
    // 1. Businesses filtered by area and maxDistanceKm
    const bizRes = await fetch(`${baseUrl}/api/v1/businesses?area=KPHB&maxDistanceKm=2`, {
      headers: authHeaders(customerToken),
    });
    assert.equal(bizRes.status, 200);
    const bizData = (await bizRes.json()) as {
      businesses: { area: string; distanceKm: number }[];
      products: unknown[];
    };
    assert.ok(bizData.businesses.length >= 1);
    assert.ok(
      bizData.businesses.every(
        (b) => b.area.toLowerCase().includes('kphb') && b.distanceKm <= 2
      )
    );

    // 2. Showcase filtered by area
    const scRes = await fetch(`${baseUrl}/api/v1/showcase?area=KPHB`, {
      headers: authHeaders(customerToken),
    });
    assert.equal(scRes.status, 200);
    const scData = (await scRes.json()) as {
      posts: { area: string }[];
    };
    assert.ok(scData.posts.length >= 1);
    assert.ok(scData.posts.every((p) => p.area.toLowerCase().includes('kphb')));

    // 3. Unified nearby discovery endpoint with area + lat/lon + radiusKm
    const nearbyRes = await fetch(
      `${baseUrl}/api/v1/locations/nearby?area=KPHB&lat=17.4926&lon=78.3911&radiusKm=5`
    );
    assert.equal(nearbyRes.status, 200);
    const nearbyData = (await nearbyRes.json()) as {
      query: { area: string | null; radiusKm: number };
      businesses: { area: string; distanceKm: number }[];
      products: unknown[];
      technicians: { area: string; distanceKm: number }[];
      showcasePosts: unknown[];
    };
    assert.equal(nearbyData.query.area, 'KPHB');
    assert.equal(nearbyData.query.radiusKm, 5);
    assert.ok(nearbyData.businesses.length >= 1);
    assert.ok(nearbyData.technicians.length >= 1);
    assert.ok(nearbyData.showcasePosts.length >= 1);
    assert.ok(nearbyData.businesses.every((b) => b.distanceKm <= 5));
    assert.ok(nearbyData.technicians.every((t) => t.distanceKm <= 5));
  });

  it('encrypts partner bank details, enforces RBAC/KYC, settles completed jobs, and executes atomic idempotent payouts', async () => {
    const partnerPhone = '9848055599';
    const partnerToken = await loginAs(partnerPhone, 'partner');

    // 1. RBAC: customer cannot configure partner payout accounts or request payouts
    const custBankRes = await fetch(`${baseUrl}/api/partners/me/payout-account`, {
      method: 'PUT',
      headers: authHeaders(customerToken),
      body: JSON.stringify({
        accountHolderName: 'Customer Blocked',
        bankName: 'HDFC Bank',
        accountNumber: '123456789012',
        ifscCode: 'HDFC0001234',
      }),
    });
    assert.equal(custBankRes.status, 403);

    // 2. Register new partner + encrypted bank payout details
    const regRes = await fetch(`${baseUrl}/api/partners/register`, {
      method: 'POST',
      headers: authHeaders(partnerToken),
      body: JSON.stringify({
        name: 'Cashfree Pro Partner',
        phone: `+91 ${partnerPhone}`,
        area: 'KPHB Phase 3',
        specialty: ['plumbing'],
        experienceYears: 4,
        govIdType: 'aadhaar',
        idProofNumber: '234567890123',
        govIdDocUri: '/uploads/kyc_test.jpg',
        govIdDocName: 'kyc_test.jpg',
        warrantyDays: 30,
        languages: ['Telugu', 'English'],
        payoutAccount: {
          accountHolderName: 'Cashfree Pro Partner',
          bankName: 'HDFC Bank',
          accountNumber: '50100234564321',
          ifscCode: 'HDFC0001234',
          upiId: 'pro@okhdfcbank',
        },
      }),
    });
    assert.equal(regRes.status, 201);
    const regData = (await regRes.json()) as {
      partner: { id: string; kycStatus: string; payoutAccount: { accountNumberMasked: string } };
    };
    assert.equal(regData.partner.kycStatus, 'pending');
    assert.equal(regData.partner.payoutAccount.accountNumberMasked, 'XXXX4321');

    // Verify plaintext bank account is encrypted at rest in DB
    const dbAcc = await db.query<{ account_number_encrypted: string }>(
      'SELECT account_number_encrypted FROM partner_payout_accounts WHERE partner_id = $1',
      [regData.partner.id]
    );
    assert.equal(dbAcc.rows.length, 1);
    assert.ok(!dbAcc.rows[0].account_number_encrypted.includes('50100234564321'));

    // 3. New partner earnings must be zero
    const earnZeroRes = await fetch(`${baseUrl}/api/partner/earnings`, {
      headers: authHeaders(partnerToken),
    });
    assert.equal(earnZeroRes.status, 200);
    const earnZero = (await earnZeroRes.json()) as {
      availableBalance: number;
      todayEarnings: number;
      ledger: unknown[];
    };
    assert.equal(earnZero.availableBalance, 0);
    assert.equal(earnZero.todayEarnings, 0);
    assert.equal(earnZero.ledger.length, 0);

    // 4. Pending-KYC partner cannot withdraw
    const pendingPoRes = await fetch(`${baseUrl}/api/partner/payouts`, {
      method: 'POST',
      headers: authHeaders(partnerToken),
      body: JSON.stringify({ amount: 100, transferMode: 'bank_imps' }),
    });
    assert.equal(pendingPoRes.status, 403);

    // 5. Admin approves KYC, customer books, and partner completes job -> auto-credits ledger
    const kycApprove = await fetch(
      `${baseUrl}/api/admin/partners/${regData.partner.id}/kyc`,
      {
        method: 'PATCH',
        headers: authHeaders(adminToken),
        body: JSON.stringify({ status: 'approved' }),
      }
    );
    assert.equal(kycApprove.status, 200);

    const bookRes = await fetch(`${baseUrl}/api/bookings`, {
      method: 'POST',
      headers: authHeaders(customerToken),
      body: JSON.stringify({
        serviceId: 'plumb-tap-leak',
        technicianId: regData.partner.id,
        dateLabel: 'Today',
        timeSlot: '2:00 PM – 3:00 PM',
        address: 'Flat 302, Sri Sai Residency, KPHB Phase 3',
      }),
    });
    assert.equal(bookRes.status, 201);
    const bookData = (await bookRes.json()) as { booking: { id: string; price: number } };

    for (let step = 0; step < 3; step++) {
      const adv = await fetch(`${baseUrl}/api/bookings/${bookData.booking.id}/advance`, {
        method: 'PATCH',
        headers: authHeaders(partnerToken),
      });
      assert.equal(adv.status, 200);
    }

    const earnAfterRes = await fetch(`${baseUrl}/api/partner/earnings`, {
      headers: authHeaders(partnerToken),
    });
    const earnAfter = (await earnAfterRes.json()) as {
      availableBalance: number;
      todayEarnings: number;
      totalEarned: number;
    };
    assert.equal(earnAfter.availableBalance, bookData.booking.price);
    assert.equal(earnAfter.todayEarnings, bookData.booking.price);

    // 6. Overdraft blocked, valid payout succeeds with idempotent replay
    const overRes = await fetch(`${baseUrl}/api/partner/payouts`, {
      method: 'POST',
      headers: authHeaders(partnerToken),
      body: JSON.stringify({
        amount: earnAfter.availableBalance + 500,
        transferMode: 'bank_imps',
      }),
    });
    assert.equal(overRes.status, 400);

    const idemKey = `idem-test-${Date.now()}`;
    const poRes = await fetch(`${baseUrl}/api/partner/payouts`, {
      method: 'POST',
      headers: authHeaders(partnerToken),
      body: JSON.stringify({
        amount: 100,
        transferMode: 'bank_imps',
        idempotencyKey: idemKey,
      }),
    });
    assert.equal(poRes.status, 201);
    const poData = (await poRes.json()) as {
      payout: { id: string; status: string; amount: number };
      earnings: { availableBalance: number };
    };
    assert.equal(poData.payout.status, 'success');
    assert.equal(poData.earnings.availableBalance, earnAfter.availableBalance - 100);

    // Replay same idempotencyKey -> returns same payout without double debit
    const replayRes = await fetch(`${baseUrl}/api/partner/payouts`, {
      method: 'POST',
      headers: authHeaders(partnerToken),
      body: JSON.stringify({
        amount: 100,
        transferMode: 'bank_imps',
        idempotencyKey: idemKey,
      }),
    });
    assert.equal(replayRes.status, 201);
    const replayData = (await replayRes.json()) as {
      idempotentReplay: boolean;
      earnings: { availableBalance: number };
    };
    assert.equal(replayData.idempotentReplay, true);
    assert.equal(replayData.earnings.availableBalance, earnAfter.availableBalance - 100);

    // 7. Signed Cashfree Payout Reversal Webhook refunds balance atomically
    const ts = String(Date.now());
    const webhookBody = JSON.stringify({
      event: 'TRANSFER_REVERSED',
      data: {
        transferId: poData.payout.id,
        reason: 'Beneficiary bank rejected IFSC',
      },
    });
    const secret =
      process.env.CASHFREE_PAYOUT_CLIENT_SECRET ||
      process.env.PAYMENT_WEBHOOK_SECRET ||
      'nearby360-dev-payment-secret-change-in-production';
    const sig = crypto
      .createHmac('sha256', secret)
      .update(`${ts}${webhookBody}`)
      .digest('base64');

    const whRes = await fetch(`${baseUrl}/api/payments/cashfree/payout-webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-timestamp': ts,
        'x-webhook-signature': sig,
      },
      body: webhookBody,
    });
    assert.equal(whRes.status, 200);

    const earnRefundedRes = await fetch(`${baseUrl}/api/partner/earnings`, {
      headers: authHeaders(partnerToken),
    });
    const earnRefunded = (await earnRefundedRes.json()) as { availableBalance: number };
    assert.equal(earnRefunded.availableBalance, earnAfter.availableBalance);
  });

  it('supports shop order payment orders and Cashfree status lookup with ownership check', async () => {
    const bizRes = await fetch(`${baseUrl}/api/v1/businesses`, {
      headers: authHeaders(customerToken),
    });
    const bizData = (await bizRes.json()) as {
      products: { id: string; price: number }[];
    };
    const product = bizData.products[0];

    const ordRes = await fetch(`${baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: authHeaders(customerToken),
      body: JSON.stringify({
        address: 'Flat 302, Sri Sai Residency, KPHB Phase 3',
        paymentMethod: 'UPI',
        items: [{ productId: product.id, quantity: 1 }],
      }),
    });
    assert.equal(ordRes.status, 201);
    const ordData = (await ordRes.json()) as {
      order: { id: string; totalAmount: number };
    };

    const payCreateRes = await fetch(`${baseUrl}/api/v1/payments/create-order`, {
      method: 'POST',
      headers: authHeaders(customerToken),
      body: JSON.stringify({ itemType: 'order', itemId: ordData.order.id }),
    });
    assert.equal(payCreateRes.status, 201);
    const payCreate = (await payCreateRes.json()) as {
      order: { orderId: string; itemType: string; itemId: string; amount: number };
      sandboxPayment?: { paymentId: string; signature: string };
    };
    assert.equal(payCreate.order.itemType, 'order');
    assert.equal(payCreate.order.itemId, ordData.order.id);
    assert.equal(payCreate.order.amount, ordData.order.totalAmount);

    // Other user cannot query another user's payment order status
    const otherToken = await loginAs('9988776611', 'customer');
    const otherRes = await fetch(
      `${baseUrl}/api/v1/payments/cashfree/status/${payCreate.order.orderId}`,
      { headers: authHeaders(otherToken) }
    );
    assert.equal(otherRes.status, 403);

    // Before verification -> paid: false
    const statusBeforeRes = await fetch(
      `${baseUrl}/api/v1/payments/cashfree/status/${payCreate.order.orderId}`,
      { headers: authHeaders(customerToken) }
    );
    assert.equal(statusBeforeRes.status, 200);
    const statusBefore = (await statusBeforeRes.json()) as { paid: boolean };
    assert.equal(statusBefore.paid, false);

    // Verify sandbox payment -> order status becomes 'paid' & status endpoint returns paid: true
    assert.ok(payCreate.sandboxPayment);
    const verRes = await fetch(`${baseUrl}/api/v1/payments/verify`, {
      method: 'POST',
      headers: authHeaders(customerToken),
      body: JSON.stringify({
        orderId: payCreate.order.orderId,
        paymentId: payCreate.sandboxPayment.paymentId,
        signature: payCreate.sandboxPayment.signature,
      }),
    });
    assert.equal(verRes.status, 200);

    const statusAfterRes = await fetch(
      `${baseUrl}/api/v1/payments/cashfree/status/${payCreate.order.orderId}`,
      { headers: authHeaders(customerToken) }
    );
    assert.equal(statusAfterRes.status, 200);
    const statusAfter = (await statusAfterRes.json()) as { paid: boolean; orderStatus: string };
    assert.equal(statusAfter.paid, true);
    assert.equal(statusAfter.orderStatus, 'PAID');

    const ordersRes = await fetch(`${baseUrl}/api/v1/orders`, {
      headers: authHeaders(customerToken),
    });
    const ordersData = (await ordersRes.json()) as {
      orders: Array<{ id: string; status: string }>;
    };
    const updatedOrder = ordersData.orders.find((o) => o.id === ordData.order.id);
    assert.equal(updatedOrder?.status, 'paid');
  });

  it('isolates profile, bookings, appliances, and quotes per unique JWT user', async () => {
    const tokenA = await loginAs('7995727830', 'customer');
    const tokenB = await loginAs('7680099774', 'customer');

    await fetch(`${baseUrl}/api/profile`, {
      method: 'PUT',
      headers: authHeaders(tokenA),
      body: JSON.stringify({
        name: 'Sher Ramu',
        email: 'sherramu@example.com',
        savedAddress: 'Flat 101, KPHB Phase 1, Hyderabad',
        locality: 'KPHB Phase 1, Hyderabad',
      }),
    });

    await fetch(`${baseUrl}/api/profile`, {
      method: 'PUT',
      headers: authHeaders(tokenB),
      body: JSON.stringify({
        name: 'Soumya',
        email: 'soums.0309@gmail.com',
        savedAddress: 'Flat 202, KPHB Phase 2, Hyderabad',
        locality: 'KPHB Phase 2, Hyderabad',
      }),
    });

    const appResB = await fetch(`${baseUrl}/api/appliances`, {
      method: 'POST',
      headers: authHeaders(tokenB),
      body: JSON.stringify({
        name: 'Soumya AC',
        brand: 'LG',
        categoryId: 'ac',
      }),
    });
    assert.equal(appResB.status, 201);

    const stateARes = await fetch(`${baseUrl}/api/state`, {
      headers: authHeaders(tokenA),
    });
    assert.equal(stateARes.status, 200);
    const stateA = (await stateARes.json()) as {
      profile: { name: string; phone: string; email: string };
      appliances: { name: string }[];
      bookings: unknown[];
    };
    assert.equal(stateA.profile.name, 'Sher Ramu');
    assert.equal(stateA.profile.phone, '+91 79957 27830');
    assert.equal(stateA.profile.email, 'sherramu@example.com');
    assert.equal(stateA.appliances.length, 0);
    assert.equal(stateA.bookings.length, 0);

    const stateBRes = await fetch(`${baseUrl}/api/state`, {
      headers: authHeaders(tokenB),
    });
    const stateB = (await stateBRes.json()) as {
      profile: { name: string; phone: string; email: string };
      appliances: { name: string }[];
    };
    assert.equal(stateB.profile.name, 'Soumya');
    assert.equal(stateB.profile.phone, '+91 76800 99774');
    assert.equal(stateB.appliances.length, 1);
  });

  it('registers local business with KYC pending, hides until admin approves, and adds products', async () => {
    const ownerToken = await loginAs('9848011223', 'partner');

    const regRes = await fetch(`${baseUrl}/api/businesses/register`, {
      method: 'POST',
      headers: authHeaders(ownerToken),
      body: JSON.stringify({
        name: 'Sri Laxmi Electricals & Hardware',
        category: 'Shops & Repairs',
        phone: '+91 98480 11223',
        area: 'KPHB Phase 2, Hyderabad',
        openHours: '9:00 AM - 9:00 PM',
        govIdType: 'aadhaar',
        idProofNumber: '123456789012',
        govIdDocUri: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
        govIdDocName: 'shop_aadhaar.jpg',
      }),
    });
    assert.equal(regRes.status, 201);
    const { business } = (await regRes.json()) as {
      business: { id: string; kycStatus: string; verified: boolean };
    };
    assert.equal(business.kycStatus, 'pending');
    assert.equal(business.verified, false);

    // Owner sees their own shop via /businesses/me
    const meRes = await fetch(`${baseUrl}/api/businesses/me`, {
      headers: authHeaders(ownerToken),
    });
    assert.equal(meRes.status, 200);
    const meData = (await meRes.json()) as { business: { id: string } };
    assert.equal(meData.business.id, business.id);

    // Hidden from customer list until admin approves KYC
    const listBefore = (await (
      await fetch(`${baseUrl}/api/businesses`, {
        headers: authHeaders(customerToken),
      })
    ).json()) as { businesses: { id: string }[] };
    assert.equal(
      listBefore.businesses.some((b) => b.id === business.id),
      false
    );

    // Admin approves shop KYC
    const approveRes = await fetch(
      `${baseUrl}/api/admin/businesses/${business.id}/kyc`,
      {
        method: 'PATCH',
        headers: authHeaders(adminToken),
        body: JSON.stringify({ status: 'approved' }),
      }
    );
    assert.equal(approveRes.status, 200);

    // Owner adds real product to shop
    const prodRes = await fetch(
      `${baseUrl}/api/businesses/${business.id}/products`,
      {
        method: 'POST',
        headers: authHeaders(ownerToken),
        body: JSON.stringify({
          name: 'Philips 9W LED Bulb Pack (4)',
          price: 349,
          mrp: 499,
          stock: 30,
          description: 'Warm white energy saving LED pack',
        }),
      }
    );
    assert.equal(prodRes.status, 201);

    // Now visible to customers with product attached
    const listAfter = (await (
      await fetch(`${baseUrl}/api/businesses`, {
        headers: authHeaders(customerToken),
      })
    ).json()) as {
      businesses: { id: string; verified: boolean }[];
      products: { businessId: string; name: string }[];
    };
    const foundBiz = listAfter.businesses.find((b) => b.id === business.id);
    assert.ok(foundBiz);
    assert.equal(foundBiz.verified, true);
    assert.ok(
      listAfter.products.some(
        (p) => p.businessId === business.id && p.name.includes('Philips')
      )
    );
  });
});

import type { DbClient } from '../../config/database.js';

export class AdminRepository {
  constructor(private readonly db: DbClient) {}

  async getAnalytics(): Promise<{
    totalUsers: number;
    totalPartners: number;
    pendingKyc: number;
    totalBookings: number;
    totalOrders: number;
    totalRevenue: number;
  }> {
    const [
      usersRes,
      partnersRes,
      pendingRes,
      bookingsRes,
      bookingRevRes,
      ordersRes,
      orderRevRes,
    ] = await Promise.all([
      this.db.query<{ c: string }>('SELECT COUNT(*)::text AS c FROM users'),
      this.db.query<{ c: string }>('SELECT COUNT(*)::text AS c FROM technicians'),
      this.db.query<{ c: string }>(
        `SELECT COUNT(*)::text AS c FROM technicians WHERE kyc_status = 'pending'`
      ),
      this.db.query<{ c: string }>('SELECT COUNT(*)::text AS c FROM bookings'),
      this.db.query<{ s: string }>(
        `SELECT COALESCE(SUM(price), 0)::text AS s FROM bookings WHERE status != 'cancelled'`
      ),
      this.db.query<{ c: string }>('SELECT COUNT(*)::text AS c FROM orders'),
      this.db.query<{ s: string }>(
        `SELECT COALESCE(SUM(total_amount), 0)::text AS s FROM orders`
      ),
    ]);

    return {
      totalUsers: Math.max(Number(usersRes.rows[0]?.c ?? 0), 1),
      totalPartners: Number(partnersRes.rows[0]?.c ?? 0),
      pendingKyc: Number(pendingRes.rows[0]?.c ?? 0),
      totalBookings: Number(bookingsRes.rows[0]?.c ?? 0),
      totalOrders: Number(ordersRes.rows[0]?.c ?? 0),
      totalRevenue:
        Number(bookingRevRes.rows[0]?.s ?? 0) + Number(orderRevRes.rows[0]?.s ?? 0),
    };
  }
}

import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors.js';
import type { AuthUser } from '../../utils/security.js';
import type { AuditService } from '../audit/audit.service.js';
import type { OrdersRepository } from './orders.repository.js';

export class OrdersService {
  constructor(
    private readonly repo: OrdersRepository,
    private readonly audit: AuditService
  ) {}

  async listOrders(actor?: AuthUser) {
    if (!actor || actor.role === 'admin') {
      const orders = await this.repo.listOrders();
      return { orders };
    }
    const orders = await this.repo.listOrders({ userPhone: actor.phone });
    return { orders };
  }

  async listMyBusinessOrders(actor: AuthUser) {
    const businessId = await this.repo.findBusinessIdByOwner(actor.sub, actor.phone);
    if (!businessId) {
      return { orders: [] };
    }
    const orders = await this.repo.listOrders({ businessId });
    return { orders };
  }

  async updateOrderStatus(actor: AuthUser, orderId: string, status: string) {
    const orderMeta = await this.repo.findOrderById(orderId);
    if (!orderMeta) {
      throw new NotFoundError('Order not found');
    }
    if (actor.role !== 'admin') {
      const myBizId = await this.repo.findBusinessIdByOwner(actor.sub, actor.phone);
      if (!myBizId || myBizId !== orderMeta.businessId) {
        throw new ForbiddenError('Not authorized to update this order');
      }
    }
    const allowedTransitions: Record<string, string[]> = {
      confirmed: ['preparing', 'packed', 'out_for_delivery', 'cancelled'],
      preparing: ['packed', 'out_for_delivery', 'cancelled'],
      packed: ['out_for_delivery', 'delivered', 'cancelled'],
      out_for_delivery: ['delivered', 'cancelled'],
      delivered: [],
      cancelled: [],
    };
    const allowed = allowedTransitions[orderMeta.status] ?? ['packed', 'out_for_delivery', 'delivered', 'cancelled'];
    if (status !== orderMeta.status && !allowed.includes(status)) {
      throw new BadRequestError(`Cannot move order from ${orderMeta.status} to ${status}`);
    }
    const updated = await this.repo.updateOrderStatus(orderId, status, actor.sub, actor.role);
    if (!updated) {
      throw new NotFoundError('Order not found');
    }
    await this.audit.log(actor.phone, actor.role, 'ORDER_STATUS_UPDATED', orderId, status);
    return { order: updated };
  }

  async createOrder(
    actor: AuthUser,
    input: {
      address: string;
      paymentMethod: string;
      items: { productId: string; quantity: number }[];
    }
  ) {
    let order;
    try {
      order = await this.repo.createOrder({
        userPhone: actor.phone,
        ...input,
      });
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'MIXED_BUSINESS_CART') {
        throw new BadRequestError('Please order items from one shop at a time.');
      }
      if (code === 'INSUFFICIENT_STOCK') {
        throw new ConflictError((err as Error).message || 'Insufficient stock for an item in your cart.');
      }
      throw err;
    }
    if (!order) {
      throw new BadRequestError('Invalid product or empty cart');
    }

    await this.audit.log(
      actor.phone,
      actor.role,
      'ORDER_CREATED',
      order.id,
      `Total Rs ${order.totalAmount}`
    );

    const orders = await this.repo.listOrders({ userPhone: actor.phone });
    return { order, orders };
  }
}

import { BadRequestError } from '../../utils/errors.js';
import type { AuthUser } from '../../utils/security.js';
import type { AuditService } from '../audit/audit.service.js';
import type { OrdersRepository } from './orders.repository.js';

export class OrdersService {
  constructor(
    private readonly repo: OrdersRepository,
    private readonly audit: AuditService
  ) {}

  async listOrders() {
    const orders = await this.repo.listOrders();
    return { orders };
  }

  async createOrder(
    actor: AuthUser,
    input: {
      address: string;
      paymentMethod: string;
      items: { productId: string; quantity: number }[];
    }
  ) {
    const order = await this.repo.createOrder({
      userPhone: actor.phone,
      ...input,
    });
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

    const orders = await this.repo.listOrders();
    return { order, orders };
  }
}

import { z } from 'zod';

export const createOrderSchema = z.object({
  address: z.string().min(8).max(240),
  paymentMethod: z.enum(['UPI', 'Card', 'Cash on Delivery']).default('UPI'),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.number().int().min(1).max(20),
      })
    )
    .min(1),
});

export const updateOrderStatusSchema = z.object({
  status: z.enum(['confirmed', 'packed', 'out_for_delivery', 'delivered', 'cancelled']),
});

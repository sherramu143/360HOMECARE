import { z } from 'zod';

export const createPaymentOrderSchema = z.object({
  itemType: z.enum(['plan', 'booking', 'order']),
  itemId: z.string().min(1),
});

export const verifyPaymentSchema = z.object({
  orderId: z.string().min(1),
  paymentId: z.string().min(1),
  signature: z.string().min(32),
});

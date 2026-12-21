import { z } from 'zod';

export const requestOtpSchema = z.object({
  phone: z.string().min(10).max(20),
  role: z.enum(['customer', 'partner', 'admin']).default('customer'),
});

export const verifyOtpSchema = z.object({
  phone: z.string().min(10).max(20),
  otp: z.string().length(6),
  role: z.enum(['customer', 'partner', 'admin']).default('customer'),
});

import { z } from 'zod';

export const addApplianceSchema = z.object({
  name: z.string().min(2).max(80),
  brand: z.string().min(2).max(60),
  model: z.string().max(80).optional().default('Standard Model'),
  categoryId: z.string().min(1).max(40),
  warrantyExpiry: z.string().max(40).optional().default('15 Dec 2028'),
  serialNumber: z.string().max(60).optional().default('HC360-REG'),
});

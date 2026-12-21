import { z } from 'zod';

export const createShowcaseSchema = z.object({
  businessId: z.string().max(80).optional(),
  partnerName: z.string().min(2).max(80),
  businessName: z.string().min(2).max(100),
  category: z.string().min(2).max(60),
  area: z.string().min(2).max(100),
  title: z.string().max(120).optional().default(''),
  caption: z.string().max(500).optional().default(''),
  mediaType: z.enum(['image', 'video']),
  mediaUri: z.string().min(3).max(2_000_000),
  startingPrice: z.number().int().min(49).max(500000),
  serviceId: z.string().min(1).max(60).default('app-geyser-service'),
});

import { z } from 'zod';

export const kycUpdateSchema = z.object({
  status: z.enum(['approved', 'rejected']),
});

import { z } from 'zod';

export const chatMessageSchema = z.object({
  body: z.string().min(1).max(500),
  senderName: z.string().min(1).max(80).optional(),
});

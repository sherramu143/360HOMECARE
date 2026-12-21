import { z } from 'zod';

export const uploadMediaSchema = z.object({
  fileName: z.string().min(1).max(120),
  mimeType: z.enum([
    'image/jpeg',
    'image/jpg',
    'image/png',
    'image/webp',
    'video/mp4',
    'video/quicktime',
  ]),
  base64: z.string().min(16),
});

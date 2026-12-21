import { z } from 'zod';

export const payoutAccountSchema = z.object({
  accountHolderName: z.string().trim().min(2).max(80),
  bankName: z.string().trim().min(2).max(80),
  accountNumber: z
    .string()
    .trim()
    .transform((v) => v.replace(/\s+/g, ''))
    .refine((v) => /^\d{9,18}$/.test(v), {
      message: 'Account number must be 9 to 18 digits',
    }),
  ifscCode: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => /^[A-Z]{4}0[A-Z0-9]{6}$/.test(v), {
      message: 'Invalid IFSC code format (e.g. HDFC0001234)',
    }),
  upiId: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined))
    .refine((v) => !v || /^[\w.-]{2,}@[a-zA-Z0-9]{2,}$/.test(v), {
      message: 'Invalid UPI ID format',
    }),
});

export const requestPayoutSchema = z.object({
  amount: z.number().int().min(100).max(200000),
  transferMode: z.enum(['bank_imps', 'upi']).default('bank_imps'),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
});

export const registerPartnerSchema = z.object({
  name: z.string().min(2).max(80),
  phone: z.string().min(10).max(20),
  area: z.string().min(2).max(100),
  specialty: z.array(z.string().min(1)).min(1),
  experienceYears: z.number().int().min(0).max(50),
  govIdType: z.enum(['aadhaar', 'pan', 'driving_license', 'voter_id']),
  idProofNumber: z.string().min(4).max(32),
  govIdDocUri: z.string().min(5),
  govIdDocName: z.string().min(1).max(120),
  warrantyDays: z.number().int().min(7).max(180).default(30),
  languages: z.array(z.string().min(1)).min(1).default(['Telugu', 'Hindi']),
  payoutAccount: payoutAccountSchema.optional(),
});

export const updatePartnerPhotoSchema = z.object({
  photoUri: z.string().min(3).max(2000),
});

import { z } from 'zod';

export const registerBusinessSchema = z.object({
  name: z.string().trim().min(2).max(100),
  category: z.string().trim().min(2).max(60),
  phone: z.string().trim().min(10).max(20),
  area: z.string().trim().min(2).max(120),
  openHours: z.string().trim().min(3).max(80).default('9:00 AM - 9:00 PM'),
  govIdType: z.enum(['aadhaar', 'pan', 'driving_license', 'voter_id']),
  idProofNumber: z.string().trim().min(4).max(32),
  govIdDocUri: z.string().trim().min(5).max(2_000_000),
  govIdDocName: z.string().trim().min(1).max(120),
});

export const addProductSchema = z.object({
  name: z.string().trim().min(2).max(120),
  category: z.string().trim().min(2).max(60).optional(),
  price: z.number().int().min(1).max(500000),
  mrp: z.number().int().min(1).max(500000).optional(),
  stock: z.number().int().min(0).max(100000).default(20),
  description: z.string().trim().max(500).optional().default(''),
});

export const businessKycSchema = z.object({
  status: z.enum(['approved', 'rejected']),
});

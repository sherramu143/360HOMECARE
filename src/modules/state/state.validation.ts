import { z } from 'zod';

export const profileSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  phone: z.string().min(10).max(20).optional(),
  email: z.string().max(120).optional(),
  savedAddress: z.string().min(8).max(240).optional(),
  locality: z.string().min(2).max(120).optional(),
});

export const planSchema = z.object({
  planId: z.string().nullable(),
});

export const createAddressSchema = z.object({
  label: z.string().min(1).max(40).default('Home'),
  locality: z.string().min(2).max(120),
  fullAddress: z.string().min(8).max(240),
  isDefault: z.boolean().default(false),
});

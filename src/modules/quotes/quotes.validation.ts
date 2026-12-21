import { z } from 'zod';

export const createQuoteSchema = z.object({
  serviceId: z.string().min(1).max(60),
  preferredSlot: z.string().min(1).max(60),
  address: z.string().min(8).max(240),
});

export const acceptQuoteSchema = z.object({
  offerId: z.string().min(1).max(80),
});

export const partnerQuoteSchema = z.object({
  technicianId: z.string().min(1),
  estimatedPrice: z.number().int().min(99).max(50000),
  etaText: z.string().min(2).max(80),
  note: z.string().min(2).max(240),
});

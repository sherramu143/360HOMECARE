import { z } from 'zod';

export const createBookingSchema = z.object({
  serviceId: z.string().min(1).max(60),
  technicianId: z.string().min(1).max(60),
  dateLabel: z.string().min(1).max(40),
  timeSlot: z.string().min(1).max(40),
  address: z.string().min(8).max(240),
  notes: z.string().max(400).optional(),
});

export const reviewBookingSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().max(400).optional(),
});

import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { AppError } from '../utils/errors.js';

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof z.ZodError) {
    res.status(400).json({
      error: 'Validation failed',
      details: err.flatten().fieldErrors,
    });
    return;
  }

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
    return;
  }

  // Handle PostgreSQL unique constraint violations (e.g. atomic slot lock or duplicate phone)
  const pgCode =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : undefined;

  if (pgCode === '23505') {
    res.status(409).json({
      error: 'Resource conflict: a record with these unique fields already exists.',
    });
    return;
  }

  if (pgCode === '23503') {
    res.status(400).json({
      error: 'Invalid reference: related resource does not exist.',
    });
    return;
  }

  console.error('[Nearby360 API Error]', err);
  res.status(500).json({ error: 'Internal server error' });
}

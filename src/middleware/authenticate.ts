import type { NextFunction, Request, Response } from 'express';
import { verifyJwt } from '../utils/security.js';

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required (Bearer token missing)' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const user = verifyJwt(token);
  if (!user) {
    res.status(401).json({ error: 'Invalid or expired access token' });
    return;
  }
  req.user = user;
  next();
}

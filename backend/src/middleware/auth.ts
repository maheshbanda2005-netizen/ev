import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { get } from '../db/database.js';
import type { AuthUser, Role } from '../types.js';
import { forbidden, unauthorized } from '../utils/errors.js';

interface TokenPayload {
  sub: string;
  role: Role;
}

export function signToken(user: Pick<AuthUser, 'id' | 'role'>): string {
  return jwt.sign({ sub: user.id, role: user.role } satisfies TokenPayload, env.jwtSecret, { expiresIn: '7d' });
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    throw unauthorized();
  }
  const token = header.slice(7).trim();
  let payload: TokenPayload;
  try {
    payload = jwt.verify(token, env.jwtSecret) as TokenPayload;
  } catch {
    throw unauthorized('Your session is invalid or has expired. Please sign in again.');
  }

  const user = get<AuthUser>(
    `SELECT id, name, email, phone, role, status FROM users WHERE id = ?`,
    payload.sub,
  );
  if (!user) throw unauthorized('Account no longer exists');
  if (user.status !== 'ACTIVE') {
    throw forbidden('This account has been suspended. Please contact platform support.');
  }
  req.user = user;
  next();
}

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) throw unauthorized();
    if (!roles.includes(req.user.role)) {
      throw forbidden(`This area requires one of these roles: ${roles.join(', ')}`);
    }
    next();
  };
}

export function optionalAuth(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    next();
    return;
  }
  try {
    const payload = jwt.verify(header.slice(7).trim(), env.jwtSecret) as TokenPayload;
    const user = get<AuthUser>(`SELECT id, name, email, phone, role, status FROM users WHERE id = ?`, payload.sub);
    if (user && user.status === 'ACTIVE') req.user = user;
  } catch {
    // ignore invalid optional token
  }
  next();
}

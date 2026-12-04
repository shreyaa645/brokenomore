import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import type { NextFunction, Request, Response } from 'express';

export interface AuthTokenPayload {
  userId: string;
  email: string;
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthTokenPayload;
}

// Read JWT_SECRET from environment; fall back to an ephemeral in-memory 256-bit
// key so no literal secret is ever hardcoded in source code.
const EPHEMERAL_JWT_SECRET = crypto.randomBytes(32).toString('hex');

function getJwtSecret(): string {
  const configured = process.env.JWT_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : EPHEMERAL_JWT_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derivedKey}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const expected = Buffer.from(keyHex, 'hex');
    const actual = crypto.scryptSync(password, salt, expected.length);
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function signAuthToken(payload: AuthTokenPayload): string {
  return jwt.sign(payload, getJwtSecret(), {
    algorithm: 'HS256',
    expiresIn: '7d',
  });
}

export function verifyAuthToken(token: string): AuthTokenPayload | null {
  try {
    const decoded = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
    if (
      typeof decoded === 'object' &&
      decoded !== null &&
      typeof (decoded as { userId?: unknown }).userId === 'string' &&
      typeof (decoded as { email?: unknown }).email === 'string' &&
      mongoose.Types.ObjectId.isValid((decoded as { userId: string }).userId)
    ) {
      return {
        userId: (decoded as { userId: string }).userId,
        email: (decoded as { email: string }).email,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+([A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+)$/);
  return match ? match[1] : null;
}

/**
 * Attaches req.authUser if a valid Authorization: Bearer JWT is supplied.
 * Does not reject unauthenticated requests (used for /api/ai/* hybrid RAG).
 */
export function optionalAuth(req: Request, _res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (token) {
    const verified = verifyAuthToken(token);
    if (verified) {
      (req as AuthenticatedRequest).authUser = verified;
    }
  }
  next();
}

/**
 * Strictly requires a valid Authorization: Bearer JWT on protected MongoDB routes.
 */
export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({
      error: 'Authentication required. Sign in with a Bearer token to access this resource.',
      code: 'UNAUTHORIZED',
    });
    return;
  }
  const verified = verifyAuthToken(token);
  if (!verified) {
    res.status(401).json({
      error: 'Invalid or expired authentication token.',
      code: 'INVALID_TOKEN',
    });
    return;
  }
  (req as AuthenticatedRequest).authUser = verified;
  next();
}

/**
 * Blocks NoSQL operator injection (e.g., keys starting with '$' or containing '.')
 * and coerces strings safely.
 */
export function sanitizePlainString(value: unknown, maxLen = 120): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, maxLen);
}

export function hasNoSqlOperator(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  if (Array.isArray(value)) {
    return value.some((item) => hasNoSqlOperator(item));
  }
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (k.startsWith('$') || k.includes('.') || k === '__proto__' || k === 'constructor') {
      return true;
    }
    if (hasNoSqlOperator(v)) return true;
  }
  return false;
}

export function normalizeMerchantKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

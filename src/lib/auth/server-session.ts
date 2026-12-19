import crypto from 'crypto';
import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { EmployeeRole, Permission } from '@/types';
import { hasAnyPermission } from '@/lib/auth/rbac';

export const ADMIN_SESSION_COOKIE = 'pnr_admin_session';
export const CUSTOMER_SESSION_COOKIE = 'pnr_customer_session';
export const B2B_SESSION_COOKIE = 'pnr_b2b_session';

export interface AdminSessionPayload {
  id: string;
  name: string;
  email: string;
  role: 'ADMIN';
  employeeRole: EmployeeRole;
  outletAccess: string[];
  title?: string;
  exp: number;
}

export interface CustomerSessionPayload {
  id: string;
  phone: string;
  name: string;
  role: 'CUSTOMER';
  exp: number;
}

function getSigningSecret(): string {
  const base =
    process.env.AUTH_SESSION_SECRET ||
    process.env.DATABASE_URL ||
    process.env.RAZORPAY_KEY_SECRET ||
    'pnr_local_dev_session_secret';
  return crypto.createHash('sha256').update(`pnr-session-v1:${base}`).digest('hex');
}

export function signSessionToken<T extends object>(payload: T): string {
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifySessionToken<T extends { exp?: number }>(token?: string | null): T | null {
  if (!token || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  if (!data || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(data)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as T;
    if (parsed.exp && Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function setAdminSessionCookie(
  res: NextResponse,
  admin: Omit<AdminSessionPayload, 'exp'>
): void {
  const token = signSessionToken<AdminSessionPayload>({
    ...admin,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  });
  res.cookies.set(ADMIN_SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 7 * 24 * 60 * 60,
  });
}

export function clearAdminSessionCookie(res: NextResponse): void {
  res.cookies.delete(ADMIN_SESSION_COOKIE);
}

export function setCustomerSessionCookie(
  res: NextResponse,
  customer: Omit<CustomerSessionPayload, 'exp'>
): void {
  const token = signSessionToken<CustomerSessionPayload>({
    ...customer,
    exp: Date.now() + 30 * 24 * 60 * 60 * 1000,
  });
  res.cookies.set(CUSTOMER_SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 30 * 24 * 60 * 60,
  });
}

export function clearCustomerSessionCookie(res: NextResponse): void {
  res.cookies.delete(CUSTOMER_SESSION_COOKIE);
}

export async function getAdminSession(req?: NextRequest): Promise<AdminSessionPayload | null> {
  let token: string | undefined;
  if (req) {
    token = req.cookies.get(ADMIN_SESSION_COOKIE)?.value;
  } else {
    const store = await cookies();
    token = store.get(ADMIN_SESSION_COOKIE)?.value;
  }
  const session = verifySessionToken<AdminSessionPayload>(token);
  if (!session || session.role !== 'ADMIN') return null;
  return session;
}

export async function getCustomerSession(req?: NextRequest): Promise<CustomerSessionPayload | null> {
  let token: string | undefined;
  if (req) {
    token = req.cookies.get(CUSTOMER_SESSION_COOKIE)?.value;
  } else {
    const store = await cookies();
    token = store.get(CUSTOMER_SESSION_COOKIE)?.value;
  }
  const session = verifySessionToken<CustomerSessionPayload>(token);
  if (!session || session.role !== 'CUSTOMER') return null;
  return session;
}

export async function requireAdminSession(
  req: NextRequest
): Promise<{ session: AdminSessionPayload } | { errorResponse: NextResponse }> {
  const session = await getAdminSession(req);
  if (!session) {
    return {
      errorResponse: NextResponse.json(
        { success: false, error: 'Unauthorized: Admin authentication required.' },
        { status: 401 }
      ),
    };
  }
  return { session };
}

export async function requireAdminPermission(
  req: NextRequest,
  required: Permission | Permission[]
): Promise<{ session: AdminSessionPayload } | { errorResponse: NextResponse }> {
  const auth = await requireAdminSession(req);
  if ('errorResponse' in auth) return auth;

  const perms = Array.isArray(required) ? required : [required];
  if (!hasAnyPermission(auth.session.employeeRole, perms)) {
    return {
      errorResponse: NextResponse.json(
        { success: false, error: 'Forbidden: Insufficient role permissions.' },
        { status: 403 }
      ),
    };
  }
  return auth;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(plainText: string, storedHash?: string | null): boolean {
  if (!plainText || !storedHash) return false;
  if (storedHash.startsWith('scrypt$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 3) return false;
    const [, salt, hexHash] = parts;
    const derived = crypto.scryptSync(plainText, salt, 64);
    const storedBuf = Buffer.from(hexHash, 'hex');
    return derived.length === storedBuf.length && crypto.timingSafeEqual(derived, storedBuf);
  }
  // Backward-compatible constant-time comparison for legacy plaintext records
  const a = Buffer.from(plainText, 'utf8');
  const b = Buffer.from(storedHash, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Simple in-memory fixed-window rate limiter
const rateLimitStore = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(
  req: NextRequest,
  bucket: string,
  maxRequests: number,
  windowMs: number
): NextResponse | null {
  const ip =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip')?.trim() ||
    'unknown';
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const entry = rateLimitStore.get(key);

  if (!entry || now > entry.resetAt) {
    rateLimitStore.set(key, { count: 1, resetAt: now + windowMs });
    return null;
  }

  entry.count += 1;
  if (entry.count > maxRequests) {
    return NextResponse.json(
      { success: false, error: 'Too many requests. Please wait a moment and try again.' },
      { status: 429 }
    );
  }
  return null;
}

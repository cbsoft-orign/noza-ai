import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'crypto';
import type { NextRequest, NextResponse } from 'next/server';
import { db, type AdminCredentialRecord } from '@/lib/store';
import { supabase } from '@/lib/supabase';

export const ADMIN_SESSION_COOKIE = 'noza_admin_session';
const ADMIN_SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const ADMIN_SETTINGS_KEY = 'super_admin_credentials';

export type AdminSession = {
  email: string;
  role: 'super_admin';
  expiresAt: number;
};

const globalForAdmin = globalThis as typeof globalThis & {
  __nozaAdminSessionSecret?: string;
};

function getSigningSecret(): string {
  const configured = process.env.ADMIN_SESSION_SECRET?.trim();
  if (configured) return configured;
  if (!globalForAdmin.__nozaAdminSessionSecret) {
    globalForAdmin.__nozaAdminSessionSecret = randomBytes(32).toString('hex');
  }
  return globalForAdmin.__nozaAdminSessionSecret;
}

function safeEqualText(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function hashPassword(password: string, saltHex: string): string {
  return scryptSync(password, saltHex, 64).toString('hex');
}

async function readStoredCredential(): Promise<AdminCredentialRecord | null> {
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('admin_settings')
        .select('value')
        .eq('key', ADMIN_SETTINGS_KEY)
        .maybeSingle();

      if (!error && data?.value && typeof data.value === 'object') {
        const record = data.value as Partial<AdminCredentialRecord>;
        if (record.email && record.salt && record.hash) {
          return {
            email: String(record.email),
            salt: String(record.salt),
            hash: String(record.hash),
            createdAt: String(record.createdAt ?? new Date().toISOString()),
          };
        }
      }
    } catch {
      // Fall back to runtime store if admin_settings table has not been migrated yet.
    }
  }
  return db.adminCredential;
}

export async function getAdminAuthStatus(): Promise<{
  envConfigured: boolean;
  setupRequired: boolean;
  configuredEmailHint: string | null;
}> {
  const envPassword = process.env.SUPER_ADMIN_PASSWORD?.trim() ?? '';
  const envEmail = process.env.SUPER_ADMIN_EMAIL?.trim() ?? '';
  if (envPassword) {
    return {
      envConfigured: true,
      setupRequired: false,
      configuredEmailHint: envEmail || null,
    };
  }

  const stored = await readStoredCredential();
  return {
    envConfigured: false,
    setupRequired: !stored,
    configuredEmailHint: stored?.email ?? null,
  };
}

export async function claimInitialAdminCredentials(emailRaw: string, password: string): Promise<{
  ok: boolean;
  email?: string;
  message?: string;
  status?: number;
}> {
  const envPassword = process.env.SUPER_ADMIN_PASSWORD?.trim() ?? '';
  if (envPassword) {
    return { ok: false, message: 'Admin credentials are managed via environment configuration.', status: 409 };
  }

  const existing = await readStoredCredential();
  if (existing) {
    return { ok: false, message: 'Super Admin credentials have already been claimed.', status: 409 };
  }

  const email = emailRaw.trim().toLowerCase();
  const salt = randomBytes(16).toString('hex');
  const hash = hashPassword(password, salt);
  const record: AdminCredentialRecord = {
    email,
    salt,
    hash,
    createdAt: new Date().toISOString(),
  };

  db.adminCredential = record;
  if (supabase) {
    try {
      await supabase
        .from('admin_settings')
        .insert({ key: ADMIN_SETTINGS_KEY, value: record });
    } catch {
      // Keep runtime credential active if admin_settings table is pending migration.
    }
  }

  return { ok: true, email };
}

export async function verifyAdminCredentials(emailRaw: string, password: string): Promise<{
  ok: boolean;
  email?: string;
}> {
  const email = emailRaw.trim().toLowerCase();
  if (!email || !password) return { ok: false };

  const envPassword = process.env.SUPER_ADMIN_PASSWORD?.trim() ?? '';
  const envEmail = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase() ?? '';

  if (envPassword) {
    if (envEmail && !safeEqualText(email, envEmail)) {
      return { ok: false };
    }
    if (!safeEqualText(password, envPassword)) {
      return { ok: false };
    }
    return { ok: true, email: envEmail || email };
  }

  const stored = await readStoredCredential();
  if (!stored) return { ok: false };
  if (!safeEqualText(email, stored.email.toLowerCase())) return { ok: false };

  const derived = hashPassword(password, stored.salt);
  if (!safeEqualText(derived, stored.hash)) return { ok: false };
  return { ok: true, email: stored.email };
}

export function createAdminSessionToken(email: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      email,
      role: 'super_admin',
      expiresAt: Date.now() + ADMIN_SESSION_TTL_MS,
    })
  ).toString('base64url');
  const signature = createHmac('sha256', getSigningSecret()).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

export function readAdminSession(request: NextRequest): AdminSession | null {
  const value = request.cookies.get(ADMIN_SESSION_COOKIE)?.value;
  if (!value) return null;

  const separator = value.lastIndexOf('.');
  if (separator < 1) return null;

  const payload = value.slice(0, separator);
  const signature = value.slice(separator + 1);
  const expected = createHmac('sha256', getSigningSecret()).update(payload).digest('base64url');

  const signatureBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (signatureBuffer.length !== expectedBuffer.length || !timingSafeEqual(signatureBuffer, expectedBuffer)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString()) as AdminSession;
    if (!parsed.email || parsed.role !== 'super_admin' || parsed.expiresAt <= Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function isHttpsRequest(request: NextRequest): boolean {
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  if (forwardedProto === 'https') return true;
  if (forwardedProto === 'http') return false;
  if (request.nextUrl.protocol === 'https:') return true;
  const host = request.headers.get('host') ?? '';
  if (host.startsWith('localhost') || host.startsWith('127.0.0.1')) return false;
  return process.env.NODE_ENV === 'production';
}

export function setAdminSessionCookie(response: NextResponse, request: NextRequest, token: string) {
  const maxAge = Math.floor(ADMIN_SESSION_TTL_MS / 1000);
  if (isHttpsRequest(request)) {
    response.headers.append(
      'Set-Cookie',
      `${ADMIN_SESSION_COOKIE}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=None; Partitioned`
    );
  } else {
    response.headers.append(
      'Set-Cookie',
      `${ADMIN_SESSION_COOKIE}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax`
    );
  }
}

export function clearAdminSessionCookie(response: NextResponse, request: NextRequest) {
  if (isHttpsRequest(request)) {
    response.headers.append(
      'Set-Cookie',
      `${ADMIN_SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
    );
  } else {
    response.headers.append(
      'Set-Cookie',
      `${ADMIN_SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`
    );
  }
}

export function verifyAdminMutationOrigin(request: NextRequest): boolean {
  const origin = request.headers.get('origin');
  const requestedWith = request.headers.get('x-requested-with');
  const host = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim() || request.headers.get('host');

  if (origin) {
    try {
      const originUrl = new URL(origin);
      if (host && originUrl.host === host) {
        return true;
      }
      const allowed = (process.env.CORS_ORIGINS ?? '')
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean);
      if (allowed.includes(originUrl.origin)) {
        return true;
      }
      if (originUrl.hostname === '127.0.0.1' || originUrl.hostname === 'localhost') {
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  return requestedWith === 'XMLHttpRequest';
}

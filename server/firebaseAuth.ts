import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NextFunction, Request, Response } from 'express';
import { isEmailAllowed, parseAllowedEmails } from '../src/lib/accessControl.js';

const __dirname = (() => {
  try {
    return import.meta.url ? path.dirname(fileURLToPath(import.meta.url)) : process.cwd();
  } catch {
    return process.cwd();
  }
})();

const GOOGLE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

interface GoogleJwk {
  kid: string;
  kty: string;
  alg?: string;
  n: string;
  e: string;
  use?: string;
}

export interface VerifiedAuthUser {
  uid: string;
  email: string;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: VerifiedAuthUser;
    }
  }
}

let cachedProjectId: string | null = null;

function getFirebaseProjectId(): string {
  const fromEnv = (process.env.FIREBASE_PROJECT_ID || '').trim();
  if (fromEnv) return fromEnv;
  if (cachedProjectId) return cachedProjectId;

  const candidates = [
    path.resolve(__dirname, '../firebase-applet-config.json'),
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
  ];
  for (const cfgPath of candidates) {
    try {
      if (fs.existsSync(cfgPath)) {
        const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
        if (parsed.projectId) {
          cachedProjectId = parsed.projectId.trim();
          return cachedProjectId;
        }
      }
    } catch {
      // keep trying next candidate
    }
  }
  return '';
}

let jwkCache: { keys: Map<string, GoogleJwk>; expiresAt: number } | null = null;

async function fetchGoogleJwks(): Promise<Map<string, GoogleJwk>> {
  if (jwkCache && Date.now() < jwkCache.expiresAt) {
    return jwkCache.keys;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);
  try {
    const res = await fetch(GOOGLE_JWKS_URL, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`Unable to load Google auth certificates (${res.status}).`);
    }
    const data = (await res.json()) as { keys?: GoogleJwk[] };
    const map = new Map<string, GoogleJwk>();
    for (const k of data.keys || []) {
      if (k && typeof k.kid === 'string' && k.kty === 'RSA') {
        map.set(k.kid, k);
      }
    }
    const cacheHeader = res.headers.get('cache-control') || '';
    const maxAgeMatch = cacheHeader.match(/max-age=(\d+)/i);
    const maxAgeMs = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) * 1000 : 3_600_000;
    jwkCache = { keys: map, expiresAt: Date.now() + Math.min(maxAgeMs, 6 * 3_600_000) };
    return map;
  } finally {
    clearTimeout(timer);
  }
}

function base64UrlDecode(segment: string): Buffer {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

export async function verifyFirebaseIdToken(token: string): Promise<VerifiedAuthUser> {
  const projectId = getFirebaseProjectId();
  if (!projectId) {
    throw new Error('Firebase project ID is not configured on the server.');
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid authentication token format.');
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = JSON.parse(base64UrlDecode(headerB64).toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported authentication token algorithm.');
  }

  const jwks = await fetchGoogleJwks();
  const jwk = jwks.get(header.kid);
  if (!jwk) {
    // Force refresh once in case Google rotated keys
    jwkCache = null;
    const refreshed = await fetchGoogleJwks();
    if (!refreshed.has(header.kid)) {
      throw new Error('Signing certificate not found for token.');
    }
    return verifyWithJwk(refreshed.get(header.kid)!, headerB64, payloadB64, signatureB64, projectId);
  }

  return verifyWithJwk(jwk, headerB64, payloadB64, signatureB64, projectId);
}

function verifyWithJwk(
  jwk: GoogleJwk,
  headerB64: string,
  payloadB64: string,
  signatureB64: string,
  projectId: string
): VerifiedAuthUser {
  const pubKey = crypto.createPublicKey({
    key: { kty: jwk.kty, n: jwk.n, e: jwk.e },
    format: 'jwk',
  });
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();

  const sigBuf = base64UrlDecode(signatureB64);
  if (!verifier.verify(pubKey, sigBuf)) {
    throw new Error('Invalid token signature.');
  }

  const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
  };

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== projectId) {
    throw new Error('Token audience mismatch.');
  }
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error('Token issuer mismatch.');
  }
  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('Missing user subject in token.');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Authentication session expired. Please sign in again.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 120) {
    throw new Error('Invalid token issued-at timestamp.');
  }
  if (payload.email_verified !== true || !payload.email) {
    throw new Error('Please sign in with a verified Google email address.');
  }

  return {
    uid: payload.sub,
    email: payload.email.trim().toLowerCase(),
  };
}

export async function requireAllowedUser(req: Request, res: Response, next: NextFunction) {
  const headerToken = req.headers['x-firebase-id-token'];
  const customToken =
    typeof headerToken === 'string'
      ? headerToken.trim()
      : Array.isArray(headerToken)
        ? (headerToken[0] || '').trim()
        : '';

  const authHeader = (req.headers.authorization || '').trim();
  const bearerMatch = /^Bearer\s+(.+)$/i.exec(authHeader);
  const rawToken = customToken || bearerMatch?.[1]?.trim() || '';

  if (!rawToken) {
    res.status(401).json({ error: 'Authentication required. Please sign in first.' });
    return;
  }

  try {
    const authUser = await verifyFirebaseIdToken(rawToken);
    const allowlist = parseAllowedEmails(process.env.ALLOWED_USER_EMAILS);
    if (!isEmailAllowed(authUser.email, allowlist)) {
      res.status(403).json({
        error: `Access denied for ${authUser.email}. Only authorized accounts can use this workstation.`,
      });
      return;
    }
    req.authUser = authUser;
    next();
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid or expired authentication token.';
    res.status(401).json({ error: msg });
  }
}

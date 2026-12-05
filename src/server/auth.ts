import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { getAdminCredential, getOrCreateDbSessionSecret, saveAdminCredential } from './db.ts';

let cachedSigningSecret = '';

function getSigningSecret(): string {
  const envSecret = (process.env.SESSION_SECRET || '').trim();
  if (envSecret) return envSecret;
  if (cachedSigningSecret) return cachedSigningSecret;
  try {
    cachedSigningSecret = getOrCreateDbSessionSecret(() => crypto.randomBytes(32).toString('hex'));
  } catch {
    cachedSigningSecret = crypto.randomBytes(32).toString('hex');
  }
  return cachedSigningSecret;
}

export function hashPassword(password: string, salt?: string): string {
  const usedSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, usedSalt, 64).toString('hex');
  return `${usedSalt}:${derived}`;
}

export function verifyPasswordHash(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
}

export function signAdminToken(username: string): string {
  const payload = {
    sub: username,
    role: 'admin',
    exp: Date.now() + 12 * 60 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyAdminToken(token: string): { username: string } | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', getSigningSecret()).update(encoded).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      sub?: string;
      role?: string;
      exp?: number;
    };
    if (payload.role !== 'admin' || !payload.sub || !payload.exp || payload.exp < Date.now()) {
      return null;
    }
    return { username: payload.sub };
  } catch {
    return null;
  }
}

export function getAuthConfigurationState(): { configured: boolean; defaultUsername: string } {
  const envPass = (process.env.ADMIN_PASSCODE || '').trim();
  if (envPass) {
    return {
      configured: true,
      defaultUsername: (process.env.ADMIN_USERNAME || '').trim() || 'OPSSMPA',
    };
  }
  const stored = getAdminCredential();
  if (stored) {
    return { configured: true, defaultUsername: stored.username };
  }
  return { configured: false, defaultUsername: 'OPSSMPA' };
}

export function verifyAdminCredentials(username: string, password: string): boolean {
  const cleanUser = username.trim();
  const cleanPass = password.trim();
  if (!cleanUser || !cleanPass) return false;

  const envPass = (process.env.ADMIN_PASSCODE || '').trim();
  if (envPass) {
    const envUser = (process.env.ADMIN_USERNAME || '').trim() || 'OPSSMPA';
    const userOk = cleanUser.toLowerCase() === envUser.toLowerCase();
    const a = Buffer.from(cleanPass, 'utf8');
    const b = Buffer.from(envPass, 'utf8');
    const passOk = a.length === b.length && crypto.timingSafeEqual(a, b);
    return userOk && passOk;
  }

  const stored = getAdminCredential();
  if (!stored) return false;
  if (cleanUser.toLowerCase() !== stored.username.toLowerCase()) return false;
  return verifyPasswordHash(cleanPass, stored.passwordHash);
}

export function claimFirstRunAdmin(username: string, password: string): { ok: boolean; error?: string } {
  const envPass = (process.env.ADMIN_PASSCODE || '').trim();
  if (envPass) {
    return { ok: false, error: 'Admin password is already managed by environment configuration.' };
  }
  const existing = getAdminCredential();
  if (existing) {
    return { ok: false, error: 'Akun admin sudah diklaim sebelumnya.' };
  }
  const cleanUser = username.trim();
  const cleanPass = password.trim();
  if (cleanUser.length < 3) {
    return { ok: false, error: 'Username minimal 3 karakter.' };
  }
  if (cleanPass.length < 6) {
    return { ok: false, error: 'Password minimal 6 karakter.' };
  }
  const passwordHash = hashPassword(cleanPass);
  saveAdminCredential(cleanUser, passwordHash);
  return { ok: true };
}

export interface AdminRequest extends Request {
  adminUser?: string;
}

export function requireAdmin(req: AdminRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const verified = verifyAdminToken(token);
  if (!verified) {
    res.status(401).json({ error: 'Sesi admin tidak valid atau sudah berakhir. Silakan login kembali.' });
    return;
  }
  req.adminUser = verified.username;
  next();
}

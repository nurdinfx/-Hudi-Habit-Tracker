import crypto from 'node:crypto';
import { query, queryOne } from './db.js';

export const SESSION_COOKIE_NAME = 'hudi_session';
const SESSION_TTL_DAYS = 30;

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password, salt, expectedHash) {
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export async function createSession(userId, userAgent = '') {
  const id = crypto.randomUUID();
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_DAYS * 86400000).toISOString();

  await query(
    `INSERT INTO sessions (id, user_id, token_hash, user_agent, expires_at, created_at)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [id, userId, tokenHash, String(userAgent || '').slice(0, 300), expiresAt, now.toISOString()]
  );

  return { rawToken, expiresAt };
}

export async function revokeSessionByToken(rawToken) {
  if (!rawToken) return;
  const tokenHash = hashToken(rawToken);
  await query(`DELETE FROM sessions WHERE token_hash = $1`, [tokenHash]);
}

function isLocalhostReq(req) {
  const host = String(req.headers.host || '').toLowerCase();
  return host.startsWith('localhost') || host.startsWith('127.0.0.1');
}

export function setSessionCookie(res, rawToken, req) {
  const isSecure =
    process.env.NODE_ENV === 'production' ||
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https';

  res.cookie(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: Boolean(isSecure && !isLocalhostReq(req)),
    maxAge: SESSION_TTL_DAYS * 86400000,
    path: '/',
  });
}

export function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
}

export function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    timezone: row.timezone,
    avatarColor: row.avatar_color,
    theme: row.theme,
    xp: Number(row.xp || 0),
    level: Number(row.level || 1),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function getTokenFromRequest(req) {
  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
  if (cookieToken) return cookieToken;
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) return auth.slice(7).trim();
  return null;
}

export async function getUserFromRequest(req) {
  const rawToken = getTokenFromRequest(req);
  if (!rawToken) return null;
  const tokenHash = hashToken(rawToken);
  const nowIso = new Date().toISOString();

  return queryOne(
    `SELECT u.*, s.id AS session_id, s.expires_at AS session_expires_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > $2`,
    [tokenHash, nowIso]
  );
}

export async function requireAuth(req, res, next) {
  try {
    const user = await getUserFromRequest(req);
    if (!user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const { DatabaseSync } = require('node:sqlite');

const scrypt = promisify(crypto.scrypt);
const PORT = Number(process.env.PORT || 4173);
const SESSION_DAYS = 14;
const ACTIVE_WINDOW_MS = 5 * 60 * 1000;
const PASSWORD_BYTES = 64;
const HOST = process.env.HOST || '0.0.0.0';
const publicFiles = new Set([
  'index.html',
  'styles.css',
  'auth.js',
  'app.js',
  'logo.png',
  'favicon.ico',
  'favicon-16x16.png',
  'favicon-32x32.png',
  'apple-touch-icon.png',
  'android-chrome-192x192.png',
  'android-chrome-512x512.png',
  'site.webmanifest',
  'robots.txt',
  'sitemap.xml',
  'privacy-policy.html',
  'terms.html',
  'legal-pages.js'
]);
const pagePaths = new Map([
  ['login', 'index.html'],
  ['privacy-policy', 'privacy-policy.html'],
  ['terms', 'terms.html']
]);

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function googleRedirectUri(request, context) {
  if (context.googleRedirectUri) return context.googleRedirectUri;
  if (process.env.NODE_ENV === 'production') return '';
  return `http://localhost:${PORT}/api/auth/google/callback`;
}

function normalizeIdentifier(identifier) {
  const value = String(identifier || '').trim();
  if (value.includes('@')) {
    const email = value.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new HttpError(400, 'ईमेल पता सही दर्ज करें।');
    }
    return { type: 'email', value: email };
  }

  const phone = value.replace(/[^\d]/g, '');
  if (!/^\d{10,15}$/.test(phone)) {
    throw new HttpError(400, '10 से 15 अंकों का फोन नंबर दर्ज करें।');
  }
  return { type: 'phone', value: phone };
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function createServer(options = {}) {
  const rootDir = __dirname;
  const dbPath = options.dbPath || process.env.DB_PATH || path.join(rootDir, 'data', 'dinka.sqlite');
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT,
      phone TEXT,
      password_hash TEXT,
      google_sub TEXT,
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
      created_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique
      ON users(email) WHERE email IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS users_phone_unique
      ON users(phone) WHERE phone IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS users_google_sub_unique
      ON users(google_sub) WHERE google_sub IS NOT NULL;
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);
    CREATE TABLE IF NOT EXISTS oauth_states (
      state_hash TEXT PRIMARY KEY,
      verifier TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );
  `);

  seedAdmin(db);

  const rateLimits = new Map();
  const cleanupTimer = setInterval(() => {
    const now = new Date().toISOString();
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
    db.prepare('DELETE FROM oauth_states WHERE expires_at <= ?').run(now);
    for (const [key, entry] of rateLimits) {
      if (entry.expiresAt <= Date.now()) rateLimits.delete(key);
    }
  }, 5 * 60 * 1000);
  cleanupTimer.unref();
  const server = http.createServer((request, response) => {
    request.setTimeout(30 * 1000, () => {
      if (!response.headersSent) sendJson(response, 408, { error: 'अनुरोध का समय समाप्त हुआ।' });
      response.destroy();
    });
    response.setTimeout(30 * 1000);
    Promise.resolve(handleRequest(request, response, {
      db,
      rootDir,
      rateLimits,
      googleClientId: process.env.GOOGLE_CLIENT_ID,
      googleClientSecret: process.env.GOOGLE_CLIENT_SECRET,
      googleRedirectUri: process.env.GOOGLE_REDIRECT_URI
    })).catch((error) => {
      if (!(error instanceof HttpError)) console.error('Request failed:', error);
      if (!response.headersSent) {
        const status = error instanceof HttpError ? error.status : 500;
        const message = error instanceof HttpError ? error.message : 'सर्वर में समस्या हुई।';
        sendJson(response, status, { error: message });
      }
      else response.destroy();
    });
  });

  server.on('close', () => {
    clearInterval(cleanupTimer);
    db.close();
  });
  return server;
}

function seedAdmin(db) {
  let accounts;
  if (process.env.ADMIN_ACCOUNTS) {
    try {
      accounts = JSON.parse(process.env.ADMIN_ACCOUNTS);
    } catch {
      throw new Error('ADMIN_ACCOUNTS must be a valid JSON array.');
    }
    if (!Array.isArray(accounts) || accounts.length === 0) {
      throw new Error('ADMIN_ACCOUNTS must contain at least one account.');
    }
  } else if (process.env.ADMIN_EMAIL || process.env.ADMIN_PASSWORD) {
    accounts = [{ email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD }];
  } else {
    console.warn('Admin account not configured. Set ADMIN_ACCOUNTS to enable admin login.');
    return;
  }

  const configuredEmails = new Set();
  const normalizedAccounts = accounts.map((account) => {
    if (!account || typeof account !== 'object' || Array.isArray(account)) {
      throw new Error('Each ADMIN_ACCOUNTS entry must include an email and password.');
    }
    const email = String(account.email || '').trim().toLowerCase();
    const password = String(account.password || '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error('Each admin email must be a valid email address.');
    }
    if (password.length < 8 || password.length > 128) {
      throw new Error('Each admin password must contain between 8 and 128 characters.');
    }
    if (configuredEmails.has(email)) {
      throw new Error('ADMIN_ACCOUNTS cannot contain duplicate email addresses.');
    }
    configuredEmails.add(email);
    return { email, password };
  });

  db.exec('BEGIN IMMEDIATE');
  try {
    for (const { email, password } of normalizedAccounts) {
      const salt = crypto.randomBytes(16);
      const passwordHash = `${salt.toString('hex')}:${crypto.scryptSync(password, salt, PASSWORD_BYTES).toString('hex')}`;
      const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
      if (existing) {
        db.prepare("UPDATE users SET password_hash = ?, role = 'admin' WHERE id = ?")
          .run(passwordHash, existing.id);
        continue;
      }

      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO users (id, name, email, password_hash, role, created_at, last_seen_at)
        VALUES (?, 'DINKA Admin', ?, ?, 'admin', ?, ?)
      `).run(crypto.randomUUID(), email, passwordHash, now, now);
    }

    const admins = db.prepare("SELECT id, email FROM users WHERE role = 'admin'").all();
    const demote = db.prepare("UPDATE users SET role = 'user' WHERE id = ?");
    for (const admin of admins) {
      if (!configuredEmails.has(String(admin.email || '').toLowerCase())) demote.run(admin.id);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

async function handleRequest(request, response, context) {
  const requestUrl = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
  setSecurityHeaders(response);
  if (requestUrl.pathname.startsWith('/api/')) {
    if (request.method !== 'GET' && request.method !== 'HEAD') validateOrigin(request);
    await routeApi(request, response, requestUrl, context);
    return;
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    sendJson(response, 405, { error: 'यह अनुरोध स्वीकार नहीं है।' });
    return;
  }

  let relativePath;
  try {
    const requestPath = decodeURIComponent(requestUrl.pathname === '/' ? '/index.html' : requestUrl.pathname).slice(1);
    relativePath = pagePaths.get(requestPath) || requestPath;
  } catch {
    sendJson(response, 400, { error: 'पता सही नहीं है।' });
    return;
  }
  if (!publicFiles.has(relativePath)) {
    sendJson(response, 404, { error: 'पेज नहीं मिला।' });
    return;
  }

  const filePath = path.join(context.rootDir, relativePath);
  fs.readFile(filePath, (error, content) => {
    if (error) {
      console.error(`Unable to serve ${relativePath}:`, error);
      sendJson(response, 500, { error: 'पेज लोड नहीं हो सका।' });
      return;
    }
    const contentTypes = {
      '.html': 'text/html; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.js': 'application/javascript; charset=utf-8',
      '.png': 'image/png',
      '.ico': 'image/x-icon',
      '.webmanifest': 'application/manifest+json; charset=utf-8',
      '.txt': 'text/plain; charset=utf-8',
      '.xml': 'application/xml; charset=utf-8'
    };
    if (requestUrl.pathname === '/login') response.setHeader('X-Robots-Tag', 'noindex, nofollow');
    response.writeHead(200, {
      'Content-Type': contentTypes[path.extname(filePath)] || 'application/octet-stream',
      'Cache-Control': relativePath === 'index.html' ? 'no-store' : 'public, max-age=3600',
    });
    response.end(content);
  });
}

async function routeApi(request, response, url, context) {
  const { db } = context;
  const pathname = url.pathname;
  const method = request.method;

  if (method === 'GET' && pathname === '/api/health') {
    db.prepare('SELECT 1').get();
    sendJson(response, 200, { status: 'ok', database: 'ready', timestamp: new Date().toISOString() });
    return;
  }
  if (method === 'GET' && pathname === '/api/auth/google/start') {
    startGoogleAuth(request, response, context);
    return;
  }
  if (method === 'GET' && pathname === '/api/auth/google/callback') {
    await completeGoogleAuth(request, response, url, context);
    return;
  }
  if (method === 'GET' && pathname === '/api/auth/session') {
    const user = findSessionUser(request, db, true);
    sendJson(response, 200, { user: publicUser(user) });
    return;
  }
  if (method === 'POST' && pathname === '/api/auth/register') {
    enforceRateLimit(request, context.rateLimits, 'register', 8, 15 * 60 * 1000);
    const body = await readJson(request);
    const name = String(body.name || '').trim();
    const password = String(body.password || '');
    if (name.length < 2 || name.length > 80) throw new HttpError(400, 'अपना नाम 2 से 80 अक्षरों में दर्ज करें।');
    validatePassword(password);
    const identifier = normalizeIdentifier(body.identifier);
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const passwordHash = await hashPassword(password);
    try {
      db.prepare(`
        INSERT INTO users (id, name, email, phone, password_hash, role, created_at, last_seen_at)
        VALUES (?, ?, ?, ?, ?, 'user', ?, ?)
      `).run(
        id,
        name,
        identifier.type === 'email' ? identifier.value : null,
        identifier.type === 'phone' ? identifier.value : null,
        passwordHash,
        now,
        now
      );
    } catch (error) {
      if (String(error.message).includes('UNIQUE constraint failed')) {
        throw new HttpError(409, 'इस ईमेल या फोन नंबर का अकाउंट पहले से मौजूद है।');
      }
      throw error;
    }
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    createSession(response, db, user);
    sendJson(response, 201, { user: publicUser(user) });
    return;
  }
  if (method === 'POST' && pathname === '/api/auth/login') {
    enforceRateLimit(request, context.rateLimits, 'login', 10, 15 * 60 * 1000);
    const body = await readJson(request);
    const identifier = normalizeIdentifier(body.identifier);
    const password = String(body.password || '');
    if (password.length > 128) throw new HttpError(400, 'पासवर्ड बहुत लंबा है।');
    const user = db.prepare(`
      SELECT * FROM users
      WHERE ${identifier.type} = ?
      LIMIT 1
    `).get(identifier.value);
    if (!user || !user.password_hash || !(await verifyPassword(password, user.password_hash))) {
      throw new HttpError(401, 'ईमेल/फोन या पासवर्ड सही नहीं है।');
    }
    updateLastSeen(db, user.id);
    createSession(response, db, user);
    sendJson(response, 200, { user: publicUser(user) });
    return;
  }
  if (method === 'POST' && pathname === '/api/auth/logout') {
    const token = readCookie(request, 'dinka_session');
    if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
    clearSessionCookie(response);
    sendJson(response, 200, { ok: true });
    return;
  }
  if (method === 'POST' && pathname === '/api/auth/heartbeat') {
    const user = findSessionUser(request, db, true);
    if (!user) throw new HttpError(401, 'कृपया दोबारा लॉगिन करें।');
    sendJson(response, 200, { user: publicUser(user) });
    return;
  }
  if (method === 'GET' && pathname === '/api/admin/summary') {
    const admin = findSessionUser(request, db, false);
    if (!admin || admin.role !== 'admin') throw new HttpError(403, 'यह जानकारी केवल एडमिन के लिए है।');
    const cutoff = new Date(Date.now() - ACTIVE_WINDOW_MS).toISOString();
    const counts = db.prepare(`
      SELECT
        COUNT(DISTINCT users.id) AS total,
        COUNT(DISTINCT CASE WHEN sessions.token_hash IS NOT NULL THEN users.id END) AS active
      FROM users
      LEFT JOIN sessions ON sessions.user_id = users.id
        AND sessions.last_seen_at >= ?
        AND sessions.expires_at > ?
      WHERE users.role = 'user'
    `).get(cutoff, new Date().toISOString());
    const users = db.prepare(`
      SELECT users.id, users.name, users.email, users.phone,
        users.created_at AS createdAt, users.last_seen_at AS lastSeenAt,
        EXISTS (
          SELECT 1 FROM sessions
          WHERE sessions.user_id = users.id
            AND sessions.last_seen_at >= ?
            AND sessions.expires_at > ?
        ) AS isActive
      FROM users
      WHERE users.role = 'user'
      ORDER BY users.created_at DESC
    `).all(cutoff, new Date().toISOString());
    sendJson(response, 200, {
      total: counts.total,
      active: counts.active,
      inactive: counts.total - counts.active,
      activeWindowMinutes: ACTIVE_WINDOW_MS / 60000,
      users
    });
    return;
  }

  sendJson(response, 404, { error: 'API नहीं मिली।' });
}

function validateOrigin(request) {
  const origin = request.headers.origin;
  if (!origin) return;
  const host = request.headers.host;
  try {
    if (!host || new URL(origin).host !== host) throw new HttpError(403, 'यह अनुरोध स्वीकार नहीं है।');
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(403, 'यह अनुरोध स्वीकार नहीं है।');
  }
}

async function readJson(request) {
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 16 * 1024) throw new HttpError(413, 'अनुरोध बहुत बड़ा है।');
  }
  try {
    const parsed = JSON.parse(body || '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid body');
    return parsed;
  } catch {
    throw new HttpError(400, 'फॉर्म का डेटा सही नहीं है।');
  }
}

function validatePassword(password) {
  if (password.length < 8 || password.length > 128) {
    throw new HttpError(400, 'पासवर्ड 8 से 128 अक्षरों के बीच होना चाहिए।');
  }
}

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const derived = await scrypt(password, salt, PASSWORD_BYTES);
  return `${salt.toString('hex')}:${Buffer.from(derived).toString('hex')}`;
}

async function verifyPassword(password, storedHash) {
  const [saltHex, hashHex] = String(storedHash).split(':');
  if (!saltHex || !hashHex || !/^[a-f0-9]+$/i.test(saltHex) || !/^[a-f0-9]+$/i.test(hashHex)) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = Buffer.from(await scrypt(password, Buffer.from(saltHex, 'hex'), expected.length));
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function createSession(response, db, user) {
  const token = crypto.randomBytes(32).toString('base64url');
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  db.prepare(`
    INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(hashToken(token), user.id, now.toISOString(), expires.toISOString(), now.toISOString());
  appendSetCookie(response, `dinka_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 24 * 60 * 60}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`);
}

function clearSessionCookie(response) {
  response.setHeader('Set-Cookie', `dinka_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`);
}

function appendSetCookie(response, cookie) {
  const existing = response.getHeader('Set-Cookie');
  if (!existing) {
    response.setHeader('Set-Cookie', cookie);
    return;
  }
  response.setHeader('Set-Cookie', [...(Array.isArray(existing) ? existing : [existing]), cookie]);
}

function readCookie(request, name) {
  const cookies = String(request.headers.cookie || '').split(';');
  for (const cookie of cookies) {
    const separator = cookie.indexOf('=');
    if (separator < 0) continue;
    if (cookie.slice(0, separator).trim() === name) return decodeURIComponent(cookie.slice(separator + 1).trim());
  }
  return '';
}

function findSessionUser(request, db, touch = false) {
  const token = readCookie(request, 'dinka_session');
  if (!token) return null;
  const now = new Date().toISOString();
  const session = db.prepare(`
    SELECT user_id FROM sessions
    WHERE token_hash = ? AND expires_at > ?
  `).get(hashToken(token), now);
  if (!session) return null;
  if (touch) updateLastSeen(db, session.user_id, token);
  return db.prepare('SELECT * FROM users WHERE id = ?').get(session.user_id) || null;
}

function updateLastSeen(db, userId, token) {
  const now = new Date().toISOString();
  db.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').run(now, userId);
  if (token) {
    db.prepare('UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?').run(now, hashToken(token));
  }
}

function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role
  };
}

function enforceRateLimit(request, rateLimits, route, maximum, windowMs) {
  const address = request.socket.remoteAddress || 'unknown';
  const key = `${route}:${address}`;
  const now = Date.now();
  const entry = rateLimits.get(key);
  if (!entry || entry.expiresAt <= now) {
    rateLimits.set(key, { count: 1, expiresAt: now + windowMs });
    return;
  }
  entry.count += 1;
  if (entry.count > maximum) throw new HttpError(429, 'बहुत अधिक प्रयास हुए। कुछ देर बाद फिर कोशिश करें।');
}

function startGoogleAuth(request, response, context) {
  const { googleClientId, googleClientSecret } = context;
  if (!googleClientId || !googleClientSecret) {
    redirectWithAuthError(response, 'google-not-configured');
    return;
  }
  const redirectUri = googleRedirectUri(request, context);
  if (!redirectUri) {
    redirectWithAuthError(response, 'google-not-configured');
    return;
  }
  const state = crypto.randomBytes(32).toString('base64url');
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
  context.db.prepare('INSERT INTO oauth_states (state_hash, verifier, expires_at) VALUES (?, ?, ?)')
    .run(hashToken(state), verifier, expiresAt);
  response.setHeader('Set-Cookie', `dinka_oauth_state=${state}; Path=/; HttpOnly; SameSite=Lax; Max-Age=300${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`);
  const authorizeUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authorizeUrl.search = new URLSearchParams({
    client_id: googleClientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256'
  }).toString();
  response.writeHead(302, { Location: authorizeUrl.toString(), 'Cache-Control': 'no-store' });
  response.end();
}

async function completeGoogleAuth(request, response, url, context) {
  const state = url.searchParams.get('state') || '';
  const stateCookie = readCookie(request, 'dinka_oauth_state');
  context.db.prepare('DELETE FROM oauth_states WHERE expires_at <= ?').run(new Date().toISOString());
  const oauthState = context.db.prepare('SELECT * FROM oauth_states WHERE state_hash = ? AND expires_at > ?')
    .get(hashToken(state), new Date().toISOString());
  context.db.prepare('DELETE FROM oauth_states WHERE state_hash = ?').run(hashToken(state));
  appendSetCookie(response, `dinka_oauth_state=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`);
  if (!state || state !== stateCookie || !oauthState || !url.searchParams.get('code')) {
    redirectWithAuthError(response, 'google-session-invalid');
    return;
  }

  const redirectUri = googleRedirectUri(request, context);
  if (!redirectUri) {
    redirectWithAuthError(response, 'google-not-configured');
    return;
  }
  const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code: url.searchParams.get('code'),
      client_id: context.googleClientId,
      client_secret: context.googleClientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
      code_verifier: oauthState.verifier
    })
  });
  if (!tokenResponse.ok) {
    console.error('Google token exchange failed:', tokenResponse.status);
    redirectWithAuthError(response, 'google-login-failed');
    return;
  }
  const tokens = await tokenResponse.json();
  const profileResponse = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { Authorization: `Bearer ${tokens.access_token}` }
  });
  if (!profileResponse.ok) {
    console.error('Google profile request failed:', profileResponse.status);
    redirectWithAuthError(response, 'google-login-failed');
    return;
  }
  const profile = await profileResponse.json();
  if (!profile.sub || !profile.email || profile.email_verified !== true) {
    redirectWithAuthError(response, 'google-email-unverified');
    return;
  }

  let user = context.db.prepare('SELECT * FROM users WHERE google_sub = ?').get(profile.sub);
  if (!user) {
    const existing = context.db.prepare('SELECT id FROM users WHERE email = ?').get(String(profile.email).toLowerCase());
    if (existing) {
      redirectWithAuthError(response, 'google-account-link-required');
      return;
    }
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    context.db.prepare(`
      INSERT INTO users (id, name, email, google_sub, role, created_at, last_seen_at)
      VALUES (?, ?, ?, ?, 'user', ?, ?)
    `).run(id, String(profile.name || profile.email).slice(0, 80), String(profile.email).toLowerCase(), profile.sub, now, now);
    user = context.db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  } else {
    updateLastSeen(context.db, user.id);
    user = context.db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  }
  createSession(response, context.db, user);
  response.writeHead(302, { Location: '/', 'Cache-Control': 'no-store' });
  response.end();
}

function redirectWithAuthError(response, code) {
  response.writeHead(302, { Location: `/?auth_error=${encodeURIComponent(code)}`, 'Cache-Control': 'no-store' });
  response.end();
}

function setSecurityHeaders(response) {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'same-origin');
  response.setHeader('X-Frame-Options', 'DENY');
  response.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  response.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  response.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  response.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self' https://accounts.google.com https://oauth2.googleapis.com https://openidconnect.googleapis.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
  if (process.env.NODE_ENV === 'production') {
    response.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
}

function sendJson(response, status, payload) {
  if (response.headersSent) return;
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(payload));
}

if (require.main === module) {
  const server = createServer();
  server.listen(PORT, HOST, () => {
    console.log(`DINKA Milk & Dairy app running at http://${HOST}:${PORT}`);
  });

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => {
      server.close(() => process.exit(0));
    });
  }
}

module.exports = { createServer, normalizeIdentifier };

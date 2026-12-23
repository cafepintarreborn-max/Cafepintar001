import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as XLSX from 'xlsx';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const DEFAULT_SPREADSHEET_ID =
  '1vDqox6nVHkyqm32jUtjNRKbpgOn1Mrbi3QvhfBsoB5w';
const MAX_LOGS = 500;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const RATE_WINDOW_MS = 5 * 60 * 1000; // 5 minutes
const RATE_MAX_FAILURES = 10;

const DATA_DIR = path.resolve(__dirname, '.cafepintar-data');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');

type UserRole = 'admin' | 'user';
type AccessScope = 'all' | 'directory';

interface StoredUser {
  id: string;
  username: string;
  usernameLower: string;
  displayName: string;
  role: UserRole;
  accessScope: AccessScope;
  passwordHash: string;
  mustChangePassword: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  lastLoginAt: string | null;
}

interface AccessLogEntry {
  id: string;
  timestamp: string;
  username: string;
  displayName: string;
  role: UserRole | 'guest';
  action: string;
  detail: string;
  ip: string;
  userAgent: string;
}

interface StoredProgram {
  id: string;
  title: string;
  category: string;
  priority: string;
  status: string;
  description: string;
  targetAudience: string;
  targetJenjangs: string[];
  targetMemberIds: string[];
  targetMemberNames: string[];
  targetCount: number;
  targetDate: string;
  location: string;
  pic: string;
  ownerId: string;
  ownerName: string;
  createdAt: string;
  updatedAt: string;
}

interface StoredActivityReport {
  id: string;
  title: string;
  category: string;
  date: string;
  kecamatan: string;
  kodeUpa: string;
  location: string;
  attendeesCount: number;
  pic: string;
  summary: string;
  documentationUrl: string;
  status: string;
  programId: string;
  ownerId: string;
  ownerName: string;
  createdAt: string;
  updatedAt: string;
}

interface StoredMemberUpdate {
  memberKey: string;
  nia: string;
  namaLengkap: string;
  alamatLengkapTinggal: string;
  rtTinggal: string;
  rwTinggal: string;
  kodeAlamatTinggal: string;
  kelurahanTinggal: string;
  kecamatanTinggal: string;
  kabKotaTinggal: string;
  provinsiTinggal: string;
  kelurahanKtp: string;
  kecamatanKtp: string;
  kabKotaKtp: string;
  provinsiKtp: string;
  pekerjaan: string;
  penghasilan: string;
  pendidikan: string;
  asuransiKesehatan: string;
  noHp: string;
  email: string;
  catatan: string;
  updatedByUid: string;
  updatedByName: string;
  createdAt: string;
  updatedAt: string;
}

interface AppSettings {
  appsScriptUrl: string;
  defaultSpreadsheetId: string;
  updatedAt: string | null;
  updatedBy: string | null;
}

interface StoredAttendance {
  id: string;
  programId: string;
  memberKey: string;
  nia: string;
  namaLengkap: string;
  jenjang: string;
  kodeUpa: string;
  wilayah: string;
  method: 'qr' | 'manual';
  inTarget: boolean;
  checkedInAt: string;
  checkedInBy: string;
}

interface StoreData {
  adminPasswordHash: string | null;
  adminLastLoginAt: string | null;
  users: StoredUser[];
  logs: AccessLogEntry[];
  settings: AppSettings;
  programs: StoredProgram[];
  reports: StoredActivityReport[];
  memberUpdates: Record<string, StoredMemberUpdate>;
  attendances: Record<string, StoredAttendance[]>;
}

interface SessionInfo {
  token: string;
  userId: string;
  username: string;
  displayName: string;
  role: UserRole;
  accessScope: AccessScope;
  scope: 'full' | 'password_change_only';
  createdAt: number;
  expiresAt: number;
  isEnvAdmin: boolean;
}

interface AuthenticatedRequest extends Request {
  session?: SessionInfo;
}

const sessions = new Map<string, SessionInfo>();
const loginFailures = new Map<string, { count: number; firstAttempt: number }>();

function defaultStore(): StoreData {
  return {
    adminPasswordHash: null,
    adminLastLoginAt: null,
    users: [],
    logs: [],
    settings: {
      appsScriptUrl: '',
      defaultSpreadsheetId: DEFAULT_SPREADSHEET_ID,
      updatedAt: null,
      updatedBy: null,
    },
    programs: [],
    reports: [],
    memberUpdates: {},
    attendances: {},
  };
}

function loadStore(): StoreData {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
    }
    if (!fs.existsSync(STORE_PATH)) {
      return defaultStore();
    }
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    return {
      ...defaultStore(),
      ...parsed,
      settings: {
        ...defaultStore().settings,
        ...(parsed.settings || {}),
      },
      users: Array.isArray(parsed.users) ? parsed.users : [],
      logs: Array.isArray(parsed.logs) ? parsed.logs : [],
      programs: Array.isArray(parsed.programs) ? parsed.programs : [],
      reports: Array.isArray(parsed.reports) ? parsed.reports : [],
      memberUpdates:
        parsed.memberUpdates && typeof parsed.memberUpdates === 'object'
          ? parsed.memberUpdates
          : {},
      attendances:
        parsed.attendances && typeof parsed.attendances === 'object'
          ? parsed.attendances
          : {},
    };
  } catch (err) {
    console.error('Failed to load store:', err);
    return defaultStore();
  }
}

let store: StoreData = loadStore();

function persistStore(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
  const tmpPath = path.resolve(DATA_DIR, `store.tmp.${process.pid}.${Date.now()}.json`);
  if (!tmpPath.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid store path');
  }
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
  fs.renameSync(tmpPath, STORE_PATH);
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derived = crypto.scryptSync(password, salt, 64);
    if (keyBuf.length !== derived.length) return false;
    return crypto.timingSafeEqual(keyBuf, derived);
  } catch {
    return false;
  }
}

function verifyEnvAdminPassword(password: string, envPass: string): boolean {
  const a = crypto.createHash('sha256').update(password).digest();
  const b = crypto.createHash('sha256').update(envPass).digest();
  return crypto.timingSafeEqual(a, b);
}

function getEnvAdminPassword(): string {
  return (process.env.ADMIN_PASSWORD ?? '').trim();
}

function isAdminSetupRequired(): boolean {
  return !getEnvAdminPassword() && !store.adminPasswordHash;
}

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function sanitizeUsername(val: unknown): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, 48);
}

function isValidUsernameFormat(username: string): boolean {
  return /^[a-zA-Z0-9._-]{3,48}$/.test(username);
}

function isValidSpreadsheetId(id: string): boolean {
  return /^[a-zA-Z0-9-_]{15,100}$/.test(id.trim());
}

function isValidAppsScriptUrl(url: string): boolean {
  return /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec\/?$/i.test(
    url.trim()
  );
}

function isSafeHttpUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function getClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim().slice(0, 64);
  }
  return (req.socket?.remoteAddress || 'unknown').slice(0, 64);
}

function getShortUserAgent(req: Request): string {
  const ua = req.headers['user-agent'];
  if (typeof ua !== 'string') return '';
  return ua.trim().slice(0, 140);
}

function recordLog(params: {
  username: string;
  displayName: string;
  role: UserRole | 'guest';
  action: string;
  detail: string;
  req: Request;
}): void {
  const entry: AccessLogEntry = {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    username: sanitizeText(params.username, 60) || '-',
    displayName: sanitizeText(params.displayName, 120) || '-',
    role: params.role,
    action: sanitizeText(params.action, 60),
    detail: sanitizeText(params.detail, 260),
    ip: getClientIp(params.req),
    userAgent: getShortUserAgent(params.req),
  };
  store.logs.unshift(entry);
  if (store.logs.length > MAX_LOGS) {
    store.logs = store.logs.slice(0, MAX_LOGS);
  }
  persistStore();
}

function pruneExpiredSessions(): void {
  const now = Date.now();
  for (const [token, sess] of sessions.entries()) {
    if (sess.expiresAt <= now) {
      sessions.delete(token);
    }
  }
}

function createSession(params: {
  userId: string;
  username: string;
  displayName: string;
  role: UserRole;
  accessScope: AccessScope;
  scope: 'full' | 'password_change_only';
  isEnvAdmin: boolean;
}): SessionInfo {
  pruneExpiredSessions();
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  const sess: SessionInfo = {
    token,
    userId: params.userId,
    username: params.username,
    displayName: params.displayName,
    role: params.role,
    accessScope: params.accessScope,
    scope: params.scope,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
    isEnvAdmin: params.isEnvAdmin,
  };
  sessions.set(token, sess);
  return sess;
}

function getBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length >= 20 ? token : null;
}

function requireAnySession(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  pruneExpiredSessions();
  const token = getBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Sesi tidak ditemukan. Silakan masuk kembali.' });
    return;
  }
  const sess = sessions.get(token);
  if (!sess) {
    res.status(401).json({ error: 'Sesi telah berakhir. Silakan masuk kembali.' });
    return;
  }
  req.session = sess;
  next();
}

function requireFullSession(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  requireAnySession(req, res, () => {
    if (req.session?.scope !== 'full') {
      res.status(403).json({
        error: 'Anda wajib mengganti password terlebih dahulu sebelum mengakses aplikasi.',
        code: 'MUST_CHANGE_PASSWORD',
      });
      return;
    }
    next();
  });
}

function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  requireFullSession(req, res, () => {
    if (req.session?.role !== 'admin') {
      res.status(403).json({ error: 'Akses ini khusus Administrator.' });
      return;
    }
    next();
  });
}

function publicUser(sess: SessionInfo) {
  return {
    id: sess.userId,
    username: sess.username,
    displayName: sess.displayName,
    role: sess.role,
    accessScope: sess.accessScope,
    mustChangePassword: sess.scope === 'password_change_only',
  };
}

function publicStoredUser(u: StoredUser) {
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    role: u.role,
    accessScope: u.accessScope,
    mustChangePassword: u.mustChangePassword,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
    createdBy: u.createdBy,
    lastLoginAt: u.lastLoginAt,
  };
}

function checkRateLimit(key: string): boolean {
  const now = Date.now();
  const entry = loginFailures.get(key);
  if (!entry) return true;
  if (now - entry.firstAttempt > RATE_WINDOW_MS) {
    loginFailures.delete(key);
    return true;
  }
  return entry.count < RATE_MAX_FAILURES;
}

function addRateFailure(key: string): void {
  const now = Date.now();
  const entry = loginFailures.get(key);
  if (!entry || now - entry.firstAttempt > RATE_WINDOW_MS) {
    loginFailures.set(key, { count: 1, firstAttempt: now });
  } else {
    entry.count += 1;
  }
}

function clearRateFailure(key: string): void {
  loginFailures.delete(key);
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

// ---- Auth Routes ----

app.get('/api/auth/status', (_req, res) => {
  res.json({
    adminSetupRequired: isAdminSetupRequired(),
    envAdminConfigured: Boolean(getEnvAdminPassword()),
  });
});

app.post('/api/auth/setup-admin', (req, res) => {
  if (!isAdminSetupRequired()) {
    res.status(403).json({
      error: 'Password Administrator sudah diatur sebelumnya. Silakan langsung login.',
    });
    return;
  }
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (password.length < 5 || password.length > 128) {
    res.status(400).json({ error: 'Password minimal 5 karakter.' });
    return;
  }
  store.adminPasswordHash = hashPassword(password);
  store.adminLastLoginAt = new Date().toISOString();
  persistStore();

  const sess = createSession({
    userId: 'admin',
    username: 'Admin',
    displayName: 'Administrator',
    role: 'admin',
    accessScope: 'all',
    scope: 'full',
    isEnvAdmin: false,
  });

  recordLog({
    username: 'Admin',
    displayName: 'Administrator',
    role: 'admin',
    action: 'Setup Admin',
    detail: 'Password awal Administrator berhasil dibuat.',
    req,
  });

  res.status(201).json({
    token: sess.token,
    user: publicUser(sess),
  });
});

app.post('/api/auth/login', (req, res) => {
  const username = sanitizeUsername(req.body?.username);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const usernameLower = username.toLowerCase();

  if (!username || !password) {
    res.status(400).json({ error: 'Username dan password wajib diisi.' });
    return;
  }

  const rateKey = `${getClientIp(req)}::${usernameLower}`;
  if (!checkRateLimit(rateKey)) {
    res.status(429).json({
      error: 'Terlalu banyak percobaan gagal. Tunggu beberapa menit lalu coba lagi.',
    });
    return;
  }

  // Built-in Administrator account
  if (usernameLower === 'admin') {
    const envPass = getEnvAdminPassword();
    let valid = false;
    let isEnvAdmin = false;

    if (envPass) {
      valid = verifyEnvAdminPassword(password, envPass);
      isEnvAdmin = true;
    } else if (store.adminPasswordHash) {
      valid = verifyPassword(password, store.adminPasswordHash);
    } else {
      res.status(409).json({
        error: 'Password Administrator belum diatur. Lengkapi pengaturan awal terlebih dahulu.',
        code: 'ADMIN_SETUP_REQUIRED',
      });
      return;
    }

    if (!valid) {
      addRateFailure(rateKey);
      recordLog({
        username: 'Admin',
        displayName: 'Administrator',
        role: 'guest',
        action: 'Gagal Login',
        detail: 'Password Administrator tidak sesuai.',
        req,
      });
      res.status(401).json({ error: 'Username atau password salah.' });
      return;
    }

    clearRateFailure(rateKey);
    store.adminLastLoginAt = new Date().toISOString();
    const sess = createSession({
      userId: 'admin',
      username: 'Admin',
      displayName: 'Administrator',
      role: 'admin',
      accessScope: 'all',
      scope: 'full',
      isEnvAdmin,
    });
    recordLog({
      username: 'Admin',
      displayName: 'Administrator',
      role: 'admin',
      action: 'Login',
      detail: 'Masuk sebagai Administrator.',
      req,
    });
    res.json({ token: sess.token, user: publicUser(sess) });
    return;
  }

  // Managed User accounts
  const user = store.users.find((u) => u.usernameLower === usernameLower);
  if (!user || !verifyPassword(password, user.passwordHash)) {
    addRateFailure(rateKey);
    recordLog({
      username,
      displayName: user?.displayName || '-',
      role: 'guest',
      action: 'Gagal Login',
      detail: user ? 'Password salah.' : 'Username tidak ditemukan.',
      req,
    });
    res.status(401).json({ error: 'Username atau password salah.' });
    return;
  }

  clearRateFailure(rateKey);
  user.lastLoginAt = new Date().toISOString();
  const sess = createSession({
    userId: user.id,
    username: user.username,
    displayName: user.displayName || user.username,
    role: user.role,
    accessScope: user.role === 'admin' ? 'all' : user.accessScope,
    scope: user.mustChangePassword ? 'password_change_only' : 'full',
    isEnvAdmin: false,
  });

  recordLog({
    username: user.username,
    displayName: user.displayName || user.username,
    role: user.role,
    action: 'Login',
    detail: user.mustChangePassword
      ? 'Login pertama (menunggu penggantian password).'
      : `Masuk ke ${user.accessScope === 'directory' ? 'Direktori Anggota' : 'Dashboard'}.`,
    req,
  });

  res.json({ token: sess.token, user: publicUser(sess) });
});

app.get('/api/auth/me', requireAnySession, (req: AuthenticatedRequest, res) => {
  res.json({ user: publicUser(req.session!) });
});

app.post('/api/auth/logout', requireAnySession, (req: AuthenticatedRequest, res) => {
  const sess = req.session!;
  sessions.delete(sess.token);
  recordLog({
    username: sess.username,
    displayName: sess.displayName,
    role: sess.role,
    action: 'Logout',
    detail: 'Keluar dari sesi aplikasi.',
    req,
  });
  res.json({ ok: true });
});

app.post(
  '/api/auth/change-password',
  requireAnySession,
  (req: AuthenticatedRequest, res) => {
    const sess = req.session!;
    const currentPassword =
      typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword =
      typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (newPassword.length < 5 || newPassword.length > 128) {
      res.status(400).json({ error: 'Password baru minimal 5 karakter.' });
      return;
    }

    if (sess.userId === 'admin') {
      if (sess.isEnvAdmin) {
        res.status(400).json({
          error:
            'Password Administrator diatur melalui Secret ADMIN_PASSWORD di pengaturan hosting. Ubah melalui panel Secrets.',
        });
        return;
      }
      if (!store.adminPasswordHash || !verifyPassword(currentPassword, store.adminPasswordHash)) {
        res.status(400).json({ error: 'Password lama tidak sesuai.' });
        return;
      }
      if (verifyPassword(newPassword, store.adminPasswordHash)) {
        res.status(400).json({ error: 'Password baru harus berbeda dari password sebelumnya.' });
        return;
      }
      store.adminPasswordHash = hashPassword(newPassword);
      recordLog({
        username: sess.username,
        displayName: sess.displayName,
        role: 'admin',
        action: 'Ubah Password',
        detail: 'Administrator mengganti password akunnya.',
        req,
      });
      res.json({ ok: true, user: publicUser(sess) });
      return;
    }

    const user = store.users.find((u) => u.id === sess.userId);
    if (!user) {
      res.status(404).json({ error: 'Akun pengguna tidak ditemukan.' });
      return;
    }

    const isFirstChange = sess.scope === 'password_change_only' || user.mustChangePassword;
    if (!isFirstChange && !verifyPassword(currentPassword, user.passwordHash)) {
      res.status(400).json({ error: 'Password lama tidak sesuai.' });
      return;
    }
    if (verifyPassword(newPassword, user.passwordHash)) {
      res.status(400).json({
        error: 'Password baru harus berbeda dari password sementara dari Admin.',
      });
      return;
    }

    user.passwordHash = hashPassword(newPassword);
    user.mustChangePassword = false;
    user.updatedAt = new Date().toISOString();
    sess.scope = 'full';

    recordLog({
      username: user.username,
      displayName: user.displayName || user.username,
      role: user.role,
      action: isFirstChange ? 'Ubah Password Pertama' : 'Ubah Password',
      detail: isFirstChange
        ? 'Pemilik akun telah membuat password pribadi pada login pertama.'
        : 'Pengguna memperbarui password akun.',
      req,
    });

    res.json({ ok: true, user: publicUser(sess) });
  }
);

// ---- Admin Routes (Users, Logs, Settings) ----

app.get('/api/admin/users', requireAdmin, (_req, res) => {
  res.json({
    adminAccount: {
      id: 'admin',
      username: 'Admin',
      displayName: 'Administrator',
      role: 'admin',
      accessScope: 'all',
      managedByEnv: Boolean(getEnvAdminPassword()),
      lastLoginAt: store.adminLastLoginAt,
    },
    users: store.users.map(publicStoredUser),
  });
});

app.post('/api/admin/users', requireAdmin, (req: AuthenticatedRequest, res) => {
  const username = sanitizeUsername(req.body?.username);
  const displayName = sanitizeText(req.body?.displayName, 120) || username;
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const role: UserRole = req.body?.role === 'admin' ? 'admin' : 'user';
  const accessScope: AccessScope =
    role === 'admin'
      ? 'all'
      : req.body?.accessScope === 'directory'
      ? 'directory'
      : 'all';

  if (!isValidUsernameFormat(username)) {
    res.status(400).json({
      error:
        'Username minimal 3 karakter dan hanya boleh huruf, angka, titik (.), garis bawah (_), atau strip (-).',
    });
    return;
  }
  if (username.toLowerCase() === 'admin') {
    res.status(400).json({ error: 'Username "Admin" sudah dicadangkan untuk Administrator utama.' });
    return;
  }
  if (store.users.some((u) => u.usernameLower === username.toLowerCase())) {
    res.status(409).json({ error: 'Username tersebut sudah digunakan.' });
    return;
  }
  if (password.length < 5 || password.length > 128) {
    res.status(400).json({ error: 'Password awal minimal 5 karakter.' });
    return;
  }

  const now = new Date().toISOString();
  const newUser: StoredUser = {
    id: crypto.randomUUID(),
    username,
    usernameLower: username.toLowerCase(),
    displayName,
    role,
    accessScope,
    passwordHash: hashPassword(password),
    mustChangePassword: true,
    createdAt: now,
    updatedAt: now,
    createdBy: req.session!.username,
    lastLoginAt: null,
  };

  store.users.push(newUser);
  recordLog({
    username: req.session!.username,
    displayName: req.session!.displayName,
    role: 'admin',
    action: 'Buat User',
    detail: `Membuat akun "${username}" (${role}, akses: ${accessScope === 'directory' ? 'Direktori' : 'Semua Menu'}).`,
    req,
  });

  res.status(201).json({ user: publicStoredUser(newUser) });
});

app.post(
  '/api/admin/users/:id/reset-password',
  requireAdmin,
  (req: AuthenticatedRequest, res) => {
    const targetId = String(req.params.id || '');
    const newPassword =
      typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (newPassword.length < 5 || newPassword.length > 128) {
      res.status(400).json({ error: 'Password reset minimal 5 karakter.' });
      return;
    }

    const user = store.users.find((u) => u.id === targetId);
    if (!user) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }

    user.passwordHash = hashPassword(newPassword);
    user.mustChangePassword = true;
    user.updatedAt = new Date().toISOString();

    // Revoke active sessions for that user so they re-login with the reset password
    for (const [token, sess] of sessions.entries()) {
      if (sess.userId === user.id) sessions.delete(token);
    }

    recordLog({
      username: req.session!.username,
      displayName: req.session!.displayName,
      role: 'admin',
      action: 'Reset Password',
      detail: `Reset password akun "${user.username}" (wajib ganti saat login berikutnya).`,
      req,
    });

    res.json({ ok: true, user: publicStoredUser(user) });
  }
);

app.delete('/api/admin/users/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
  const targetId = String(req.params.id || '');
  const idx = store.users.findIndex((u) => u.id === targetId);
  if (idx < 0) {
    res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
    return;
  }
  const [removed] = store.users.splice(idx, 1);

  for (const [token, sess] of sessions.entries()) {
    if (sess.userId === removed.id) sessions.delete(token);
  }

  recordLog({
    username: req.session!.username,
    displayName: req.session!.displayName,
    role: 'admin',
    action: 'Hapus User',
    detail: `Menghapus akun "${removed.username}".`,
    req,
  });

  res.json({ ok: true });
});

app.get('/api/admin/logs', requireAdmin, (_req, res) => {
  res.json({ logs: store.logs });
});

app.delete('/api/admin/logs', requireAdmin, (req: AuthenticatedRequest, res) => {
  store.logs = [];
  recordLog({
    username: req.session!.username,
    displayName: req.session!.displayName,
    role: 'admin',
    action: 'Bersihkan Log',
    detail: 'Riwayat log sebelumnya dibersihkan oleh Admin.',
    req,
  });
  res.json({ ok: true, logs: store.logs });
});

app.get('/api/admin/settings', requireAdmin, (_req, res) => {
  res.json({ settings: store.settings });
});

app.post('/api/admin/settings', requireAdmin, (req: AuthenticatedRequest, res) => {
  const rawUrl = sanitizeText(req.body?.appsScriptUrl, 500);
  const rawSheetId = sanitizeText(req.body?.defaultSpreadsheetId, 120);

  if (rawUrl && !isValidAppsScriptUrl(rawUrl)) {
    res.status(400).json({
      error:
        'URL Apps Script harus berawalan https://script.google.com/macros/s/... dan berakhiran /exec',
    });
    return;
  }
  if (rawSheetId && !isValidSpreadsheetId(rawSheetId)) {
    res.status(400).json({ error: 'ID Google Spreadsheet tidak valid.' });
    return;
  }

  store.settings.appsScriptUrl = rawUrl;
  if (rawSheetId) {
    store.settings.defaultSpreadsheetId = rawSheetId;
  }
  store.settings.updatedAt = new Date().toISOString();
  store.settings.updatedBy = req.session!.username;

  recordLog({
    username: req.session!.username,
    displayName: req.session!.displayName,
    role: 'admin',
    action: 'Pengaturan Sheet',
    detail: rawUrl
      ? 'Memperbarui koneksi Apps Script & sumber spreadsheet.'
      : 'Menyimpan ID sumber spreadsheet (Apps Script dikosongkan).',
    req,
  });

  res.json({ ok: true, settings: store.settings });
});

// ---- Public-safe Sheet Bridge Status (for logged-in users) ----

function getEffectiveAppsScriptUrl(): {
  url: string;
  source: 'env' | 'settings' | 'none';
} {
  const envUrl = String(
    process.env.APPS_SCRIPT_URL || process.env.GOOGLE_APPS_SCRIPT_URL || ''
  ).trim();
  if (envUrl && isValidAppsScriptUrl(envUrl)) {
    return { url: envUrl, source: 'env' };
  }
  const saved = String(store.settings.appsScriptUrl || '').trim();
  if (saved && isValidAppsScriptUrl(saved)) {
    return { url: saved, source: 'settings' };
  }
  return { url: '', source: 'none' };
}

let lastAppHydrateAt = 0;
let lastAppHydrateError: string | null = null;
const HYDRATE_TTL_MS = 20_000;

async function postToAppsScriptBridge(
  payload: Record<string, unknown>
): Promise<{ synced: boolean; error?: string }> {
  const { url } = getEffectiveAppsScriptUrl();
  if (!url) return { synced: false };
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      redirect: 'follow',
    });
    if (!res.ok) {
      return {
        synced: false,
        error: `Google Sheets menolak request (HTTP ${res.status}).`,
      };
    }
    const text = await res.text();
    if (!text.trim().startsWith('{')) {
      return {
        synced: false,
        error:
          'Respons Apps Script tidak valid. Pastikan kode Apps Script terbaru sudah di-deploy ulang.',
      };
    }
    const json = JSON.parse(text) as { ok?: boolean; message?: string };
    if (!json.ok) {
      return {
        synced: false,
        error: json.message || 'Gagal menyimpan ke Google Sheets.',
      };
    }
    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      error: err instanceof Error ? err.message : 'Gagal menghubungi Google Sheets.',
    };
  }
}

function safeParseJsonStrArray(val: unknown): string[] {
  if (Array.isArray(val)) {
    return val.filter((x): x is string => typeof x === 'string');
  }
  try {
    const parsed = JSON.parse(String(val || '[]'));
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string')
      : [];
  } catch {
    return [];
  }
}

function normalizeRemoteProgram(raw: Record<string, unknown>): StoredProgram | null {
  const id = sanitizeText(raw.id, 128);
  const title = sanitizeText(raw.title, 120);
  if (!id || !title) return null;
  const now = new Date().toISOString();
  const cat = String(raw.category || 'Pendataan');
  const prio = String(raw.priority || 'Sedang');
  const status = String(raw.status || 'Rencana');
  return {
    id,
    title,
    category: VALID_PROGRAM_CATS.includes(cat) ? cat : 'Pendataan',
    priority: VALID_PROGRAM_PRIORS.includes(prio) ? prio : 'Sedang',
    status: VALID_PROGRAM_STATUSES.includes(status) ? status : 'Rencana',
    description: sanitizeText(raw.description, 1000),
    targetAudience: sanitizeText(raw.targetAudience, 200),
    targetJenjangs: safeParseJsonStrArray(raw.targetJenjangs).slice(0, 10),
    targetMemberIds: safeParseJsonStrArray(raw.targetMemberIds).slice(0, 200),
    targetMemberNames: safeParseJsonStrArray(raw.targetMemberNames).slice(0, 200),
    targetCount: Math.max(0, Math.min(100000, Math.round(Number(raw.targetCount) || 0))),
    targetDate: /^\d{4}-\d{2}-\d{2}$/.test(String(raw.targetDate || ''))
      ? String(raw.targetDate)
      : '',
    location: sanitizeText(raw.location, 160),
    pic: sanitizeText(raw.pic, 120),
    ownerId: sanitizeText(raw.ownerId, 128) || 'admin',
    ownerName: sanitizeText(raw.ownerName, 120) || 'Administrator',
    createdAt: sanitizeText(raw.createdAt, 60) || now,
    updatedAt: sanitizeText(raw.updatedAt, 60) || now,
  };
}

function normalizeRemoteAttendance(raw: Record<string, unknown>): StoredAttendance | null {
  const id = sanitizeText(raw.id, 128);
  const programId = sanitizeText(raw.programId, 128);
  const memberKey = sanitizeText(raw.memberKey, 140);
  if (!id || !programId || !memberKey) return null;
  const inTargetRaw = raw.inTarget;
  const inTarget =
    typeof inTargetRaw === 'boolean'
      ? inTargetRaw
      : ['true', 'ya', '1'].includes(String(inTargetRaw || '').toLowerCase());
  return {
    id,
    programId,
    memberKey,
    nia: sanitizeText(raw.nia, 64),
    namaLengkap: sanitizeText(raw.namaLengkap, 160),
    jenjang: sanitizeText(raw.jenjang, 60),
    kodeUpa: sanitizeText(raw.kodeUpa, 60),
    wilayah: sanitizeText(raw.wilayah, 160),
    method: String(raw.method || 'qr') === 'manual' ? 'manual' : 'qr',
    inTarget,
    checkedInAt: sanitizeText(raw.checkedInAt, 60) || new Date().toISOString(),
    checkedInBy: sanitizeText(raw.checkedInBy, 120) || 'Administrator',
  };
}

async function readGvizTabRows(spreadsheetId: string, sheetName: string): Promise<string[][] | null> {
  try {
    const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
      spreadsheetId
    )}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheetName)}`;
    const res = await fetch(url, { redirect: 'follow' });
    if (!res.ok) return null;
    const csv = await res.text();
    if (!csv || /<!DOCTYPE html|<html/i.test(csv.slice(0, 200))) return null;
    const wb = XLSX.read(csv, { type: 'string' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    if (!ws) return null;
    const rows = XLSX.utils.sheet_to_json<string[]>(ws, {
      header: 1,
      raw: false,
      defval: '',
    });
    return Array.isArray(rows) ? rows : null;
  } catch {
    return null;
  }
}

function mergeHydratedData(
  remotePrograms: StoredProgram[],
  remoteAttendances: StoredAttendance[]
): void {
  const progMap = new Map<string, StoredProgram>();
  for (const p of store.programs) progMap.set(p.id, p);
  for (const rp of remotePrograms) {
    const local = progMap.get(rp.id);
    if (!local || rp.updatedAt >= local.updatedAt) {
      progMap.set(rp.id, rp);
    }
  }
  store.programs = Array.from(progMap.values()).sort((a, b) =>
    (b.createdAt || '').localeCompare(a.createdAt || '')
  );

  for (const ra of remoteAttendances) {
    if (!store.attendances[ra.programId]) store.attendances[ra.programId] = [];
    const list = store.attendances[ra.programId];
    const niaNorm = ra.nia.trim().toUpperCase();
    const exists = list.some(
      (item) =>
        item.id === ra.id ||
        item.memberKey === ra.memberKey ||
        (niaNorm && item.nia.trim().toUpperCase() === niaNorm)
    );
    if (!exists) {
      list.push(ra);
    }
  }
  for (const pid of Object.keys(store.attendances)) {
    store.attendances[pid].sort((a, b) =>
      (b.checkedInAt || '').localeCompare(a.checkedInAt || '')
    );
  }
  persistStore();
}

async function hydrateAppDataFromSheet(force = false): Promise<void> {
  if (!force && Date.now() - lastAppHydrateAt < HYDRATE_TTL_MS) return;
  lastAppHydrateAt = Date.now();
  const { url } = getEffectiveAppsScriptUrl();
  const spreadsheetId = store.settings.defaultSpreadsheetId || DEFAULT_SPREADSHEET_ID;

  // Prefer Apps Script Bridge action=read_app_data
  if (url) {
    try {
      const sep = url.includes('?') ? '&' : '?';
      const res = await fetch(`${url}${sep}action=read_app_data`, {
        method: 'GET',
        redirect: 'follow',
      });
      if (res.ok) {
        const text = await res.text();
        if (text.trim().startsWith('{')) {
          const json = JSON.parse(text) as {
            ok?: boolean;
            programs?: Record<string, unknown>[];
            attendances?: Record<string, unknown>[];
          };
          if (json.ok && Array.isArray(json.programs)) {
            const progs = json.programs
              .map(normalizeRemoteProgram)
              .filter((x): x is StoredProgram => Boolean(x));
            const atts = Array.isArray(json.attendances)
              ? json.attendances
                  .map(normalizeRemoteAttendance)
                  .filter((x): x is StoredAttendance => Boolean(x))
              : [];
            mergeHydratedData(progs, atts);
            lastAppHydrateError = null;
            return;
          }
        }
      }
    } catch (err) {
      lastAppHydrateError =
        err instanceof Error ? err.message : 'Gagal membaca data dari Apps Script.';
    }
  }

  // Fallback: read public tabs directly via gviz CSV
  const [progRows, attRows] = await Promise.all([
    readGvizTabRows(spreadsheetId, 'Program Komunitas'),
    readGvizTabRows(spreadsheetId, 'Absensi Program'),
  ]);
  const progs: StoredProgram[] = [];
  if (progRows && progRows.length >= 2 && String(progRows[0][0] || '').trim().toUpperCase() === 'ID') {
    for (let r = 1; r < progRows.length; r++) {
      const row = progRows[r];
      const item = normalizeRemoteProgram({
        id: row[0],
        title: row[1],
        category: row[2],
        priority: row[3],
        status: row[4],
        description: row[5],
        targetAudience: row[6],
        targetJenjangs: row[7],
        targetMemberIds: row[8],
        targetMemberNames: row[9],
        targetCount: row[10],
        targetDate: row[11],
        location: row[12],
        pic: row[13],
        ownerId: row[14],
        ownerName: row[15],
        createdAt: row[16],
        updatedAt: row[17],
      });
      if (item) progs.push(item);
    }
  }
  const atts: StoredAttendance[] = [];
  if (attRows && attRows.length >= 2 && String(attRows[0][0] || '').trim().toUpperCase() === 'ID') {
    for (let r = 1; r < attRows.length; r++) {
      const row = attRows[r];
      const item = normalizeRemoteAttendance({
        id: row[0],
        programId: row[1],
        memberKey: row[2],
        nia: row[3],
        namaLengkap: row[4],
        jenjang: row[5],
        kodeUpa: row[6],
        wilayah: row[7],
        method: row[8],
        inTarget: row[9],
        checkedInAt: row[10],
        checkedInBy: row[11],
      });
      if (item) atts.push(item);
    }
  }
  if (progs.length > 0 || atts.length > 0) {
    mergeHydratedData(progs, atts);
  }
}

app.get('/api/sheet-config', requireFullSession, (_req, res) => {
  const effective = getEffectiveAppsScriptUrl();
  res.json({
    defaultSpreadsheetId: store.settings.defaultSpreadsheetId || DEFAULT_SPREADSHEET_ID,
    hasAppsScriptBridge: Boolean(effective.url),
    appsScriptUrl: effective.url,
    bridgeSource: effective.source,
  });
});

// ---- Zero-Google-Login Sheet Reader Proxy ----

app.get('/api/sheet-data', requireFullSession, async (req, res) => {
  const requestedId = sanitizeText(req.query.spreadsheetId, 120);
  const spreadsheetId =
    requestedId || store.settings.defaultSpreadsheetId || DEFAULT_SPREADSHEET_ID;

  if (!isValidSpreadsheetId(spreadsheetId)) {
    res.status(400).json({ error: 'ID spreadsheet tidak valid.' });
    return;
  }

  const configuredBridge = getEffectiveAppsScriptUrl().url;

  // Strategy 1: If server has an Apps Script Bridge URL configured, try action=read first
  if (configuredBridge && isValidAppsScriptUrl(configuredBridge)) {
    try {
      const sep = configuredBridge.includes('?') ? '&' : '?';
      const bridgeRes = await fetch(`${configuredBridge}${sep}action=read`, {
        method: 'GET',
        redirect: 'follow',
      });
      if (bridgeRes.ok) {
        const text = await bridgeRes.text();
        if (text.trim().startsWith('{')) {
          const json = JSON.parse(text) as {
            ok?: boolean;
            spreadsheetTitle?: string;
            tabs?: Array<{ title: string; values: string[][] }>;
          };
          if (json.ok && Array.isArray(json.tabs) && json.tabs.length > 0) {
            res.json({
              source: 'apps_script',
              spreadsheetId,
              title: json.spreadsheetTitle || 'Spreadsheet Komunitas Cafepintar',
              tabs: json.tabs,
            });
            return;
          }
        }
      }
    } catch {
      // Fall through to public XLSX export
    }
  }

  // Strategy 2: Public Google Sheets XLSX export (works when Sheet is "Anyone with the link can view")
  try {
    const xlsxUrl = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
      spreadsheetId
    )}/export?format=xlsx`;
    const sheetRes = await fetch(xlsxUrl, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        'User-Agent': 'CafepintarDashboard/1.0',
      },
    });

    const contentType = (sheetRes.headers.get('content-type') || '').toLowerCase();
    if (
      sheetRes.ok &&
      !contentType.includes('text/html') &&
      !contentType.includes('application/json')
    ) {
      const buf = Buffer.from(await sheetRes.arrayBuffer());
      const workbook = XLSX.read(buf, { type: 'buffer', cellDates: false });
      const tabs = workbook.SheetNames.map((sheetName) => {
        const ws = workbook.Sheets[sheetName];
        const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
          header: 1,
          raw: false,
          defval: '',
        });
        const strRows = rows.map((r) =>
          Array.isArray(r) ? r.map((c) => (c === null || c === undefined ? '' : String(c))) : []
        );
        return { title: sheetName, values: strRows };
      });

      if (tabs.length > 0) {
        res.json({
          source: 'public_export',
          spreadsheetId,
          title: 'Spreadsheet Komunitas Cafepintar',
          tabs,
        });
        return;
      }
    }
  } catch {
    // Fall through to helpful error
  }

  res.status(403).json({
    code: 'SHEET_NEEDS_ACCESS',
    error:
      'Google Sheet sumber masih bersifat privat atau belum mendukung pembacaan otomatis. Agar semua pengguna dapat mengakses tanpa login Google: (1) Ubah akses Bagikan Google Sheet menjadi "Siapa saja yang memiliki link → Pelihat", ATAU (2) Perbarui kode Google Apps Script Bridge di menu Admin (sudah mendukung action=read).',
  });
});

// ---- Apps Script Write Proxy (for Member Updates without Google OAuth) ----

app.post('/api/sheet-write', requireFullSession, async (req: AuthenticatedRequest, res) => {
  const configuredBridge = getEffectiveAppsScriptUrl().url;
  if (!configuredBridge || !isValidAppsScriptUrl(configuredBridge)) {
    res.status(400).json({
      error:
        'Link Google Apps Script Bridge belum diatur oleh Admin. Buka menu Admin → Sumber Data untuk memasangnya.',
    });
    return;
  }

  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const upstream = await fetch(configuredBridge, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
      redirect: 'follow',
    });
    if (!upstream.ok) {
      res.status(502).json({
        error: `Gagal menulis ke Google Sheets melalui Apps Script (HTTP ${upstream.status}).`,
      });
      return;
    }
    const json = (await upstream.json()) as {
      ok?: boolean;
      message?: string;
      tabTitle?: string;
      rowNumber?: number;
      updatedFields?: string[];
      addedColumns?: string[];
    };
    if (!json.ok) {
      res.status(400).json({ error: json.message || 'Gagal memperbarui baris di Google Sheets.' });
      return;
    }
    recordLog({
      username: req.session!.username,
      displayName: req.session!.displayName,
      role: req.session!.role,
      action: 'Update Sheet',
      detail: `Memperbarui data anggota "${sanitizeText((body as Record<string, unknown>).namaLengkap, 80)}" ke Google Sheets.`,
      req,
    });
    res.json(json);
  } catch (err) {
    res.status(502).json({
      error:
        err instanceof Error
          ? err.message
          : 'Gagal menghubungi Apps Script Google Sheets.',
    });
  }
});

// ---- Server-side App Data Routes (Programs, Reports, Member Updates) ----

const VALID_PROGRAM_CATS = ['Aktivasi', 'Pembinaan', 'Kepemimpinan', 'Kesejahteraan', 'Pendataan', 'Sosial'];
const VALID_PROGRAM_PRIORS = ['Tinggi', 'Sedang', 'Terjadwal'];
const VALID_PROGRAM_STATUSES = ['Rencana', 'Berjalan', 'Selesai', 'Ditunda'];

app.get('/api/programs/persistence-status', requireFullSession, (_req, res) => {
  const effective = getEffectiveAppsScriptUrl();
  res.json({
    connected: Boolean(effective.url),
    source: effective.source,
    lastHydratedAt: lastAppHydrateAt ? new Date(lastAppHydrateAt).toISOString() : null,
    lastError: lastAppHydrateError,
    localProgramsCount: store.programs.length,
    localAttendanceCount: Object.values(store.attendances).reduce(
      (sum, arr) => sum + arr.length,
      0
    ),
  });
});

app.post('/api/programs/sync-to-sheet', requireFullSession, async (_req, res) => {
  const effective = getEffectiveAppsScriptUrl();
  if (!effective.url) {
    res.status(400).json({
      error:
        'Google Apps Script Bridge belum terhubung. Hubungkan terlebih dahulu agar data tersimpan permanen di Google Sheets.',
    });
    return;
  }
  await hydrateAppDataFromSheet(true);
  let syncedPrograms = 0;
  let syncedAttendance = 0;
  let lastError: string | undefined;

  for (const p of store.programs) {
    const r = await postToAppsScriptBridge({ action: 'program_upsert', program: p });
    if (r.synced) syncedPrograms++;
    else if (r.error) lastError = r.error;
  }
  for (const list of Object.values(store.attendances)) {
    for (const rec of list) {
      const r = await postToAppsScriptBridge({ action: 'attendance_add', record: rec });
      if (r.synced) syncedAttendance++;
      else if (r.error) lastError = r.error;
    }
  }
  if (lastError && syncedPrograms === 0 && store.programs.length > 0) {
    res.status(502).json({ error: lastError });
    return;
  }
  res.json({
    ok: true,
    syncedPrograms,
    syncedAttendance,
    warning: lastError,
  });
});

app.get('/api/programs', requireFullSession, async (req, res) => {
  const force = req.query.refresh === '1';
  await hydrateAppDataFromSheet(force);
  const programs = store.programs.map((p) => ({
    ...p,
    attendanceCount: (store.attendances[p.id] || []).length,
  }));
  const effective = getEffectiveAppsScriptUrl();
  res.json({
    programs,
    persistenceConnected: Boolean(effective.url),
    persistenceSource: effective.source,
  });
});

app.post('/api/programs', requireFullSession, async (req: AuthenticatedRequest, res) => {
  const b = req.body || {};
  const title = sanitizeText(b.title, 120);
  if (title.length < 2) {
    res.status(400).json({ error: 'Judul program minimal 2 karakter.' });
    return;
  }
  const now = new Date().toISOString();
  const item: StoredProgram = {
    id: crypto.randomUUID(),
    title,
    category: VALID_PROGRAM_CATS.includes(b.category) ? b.category : 'Pendataan',
    priority: VALID_PROGRAM_PRIORS.includes(b.priority) ? b.priority : 'Sedang',
    status: VALID_PROGRAM_STATUSES.includes(b.status) ? b.status : 'Rencana',
    description: sanitizeText(b.description, 1000),
    targetAudience: sanitizeText(b.targetAudience, 200),
    targetJenjangs: Array.isArray(b.targetJenjangs)
      ? b.targetJenjangs.filter((x: unknown): x is string => typeof x === 'string').slice(0, 10)
      : [],
    targetMemberIds: Array.isArray(b.targetMemberIds)
      ? b.targetMemberIds.filter((x: unknown): x is string => typeof x === 'string').slice(0, 200)
      : [],
    targetMemberNames: Array.isArray(b.targetMemberNames)
      ? b.targetMemberNames.filter((x: unknown): x is string => typeof x === 'string').slice(0, 200)
      : [],
    targetCount: Math.max(0, Math.min(100000, Math.round(Number(b.targetCount) || 0))),
    targetDate: /^\d{4}-\d{2}-\d{2}$/.test(String(b.targetDate || ''))
      ? String(b.targetDate)
      : '',
    location: sanitizeText(b.location, 160),
    pic: sanitizeText(b.pic, 120),
    ownerId: req.session!.userId,
    ownerName: req.session!.displayName,
    createdAt: now,
    updatedAt: now,
  };
  store.programs.unshift(item);
  persistStore();
  const syncRes = await postToAppsScriptBridge({
    action: 'program_upsert',
    program: item,
  });
  res.status(201).json({
    program: item,
    syncedToSheet: syncRes.synced,
    syncWarning: syncRes.error,
  });
});

app.put('/api/programs/:id', requireFullSession, async (req: AuthenticatedRequest, res) => {
  const item = store.programs.find((p) => p.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: 'Program tidak ditemukan.' });
    return;
  }
  if (req.session!.role !== 'admin' && item.ownerId !== req.session!.userId) {
    res.status(403).json({ error: 'Anda tidak memiliki izin mengubah program ini.' });
    return;
  }
  const b = req.body || {};
  const title = sanitizeText(b.title, 120);
  if (title.length < 2) {
    res.status(400).json({ error: 'Judul program minimal 2 karakter.' });
    return;
  }
  item.title = title;
  if (VALID_PROGRAM_CATS.includes(b.category)) item.category = b.category;
  if (VALID_PROGRAM_PRIORS.includes(b.priority)) item.priority = b.priority;
  if (VALID_PROGRAM_STATUSES.includes(b.status)) item.status = b.status;
  item.description = sanitizeText(b.description, 1000);
  item.targetAudience = sanitizeText(b.targetAudience, 200);
  if (Array.isArray(b.targetJenjangs)) {
    item.targetJenjangs = b.targetJenjangs
      .filter((x: unknown): x is string => typeof x === 'string')
      .slice(0, 10);
  }
  if (Array.isArray(b.targetMemberIds)) {
    item.targetMemberIds = b.targetMemberIds
      .filter((x: unknown): x is string => typeof x === 'string')
      .slice(0, 200);
  }
  if (Array.isArray(b.targetMemberNames)) {
    item.targetMemberNames = b.targetMemberNames
      .filter((x: unknown): x is string => typeof x === 'string')
      .slice(0, 200);
  }
  item.targetCount = Math.max(0, Math.min(100000, Math.round(Number(b.targetCount) || 0)));
  item.targetDate = /^\d{4}-\d{2}-\d{2}$/.test(String(b.targetDate || ''))
    ? String(b.targetDate)
    : '';
  item.location = sanitizeText(b.location, 160);
  item.pic = sanitizeText(b.pic, 120);
  item.updatedAt = new Date().toISOString();
  persistStore();
  const syncRes = await postToAppsScriptBridge({
    action: 'program_upsert',
    program: item,
  });
  res.json({
    program: item,
    syncedToSheet: syncRes.synced,
    syncWarning: syncRes.error,
  });
});

app.patch('/api/programs/:id/status', requireFullSession, async (req: AuthenticatedRequest, res) => {
  const item = store.programs.find((p) => p.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: 'Program tidak ditemukan.' });
    return;
  }
  if (req.session!.role !== 'admin' && item.ownerId !== req.session!.userId) {
    res.status(403).json({ error: 'Anda tidak memiliki izin mengubah status program ini.' });
    return;
  }
  const status = String(req.body?.status || '');
  if (!VALID_PROGRAM_STATUSES.includes(status)) {
    res.status(400).json({ error: 'Status program tidak valid.' });
    return;
  }
  item.status = status;
  item.updatedAt = new Date().toISOString();
  persistStore();
  const syncRes = await postToAppsScriptBridge({
    action: 'program_upsert',
    program: item,
  });
  res.json({
    program: item,
    syncedToSheet: syncRes.synced,
    syncWarning: syncRes.error,
  });
});

app.delete('/api/programs/:id', requireFullSession, async (req: AuthenticatedRequest, res) => {
  const idx = store.programs.findIndex((p) => p.id === req.params.id);
  if (idx < 0) {
    res.status(404).json({ error: 'Program tidak ditemukan.' });
    return;
  }
  if (req.session!.role !== 'admin' && store.programs[idx].ownerId !== req.session!.userId) {
    res.status(403).json({ error: 'Anda tidak memiliki izin menghapus program ini.' });
    return;
  }
  const [removed] = store.programs.splice(idx, 1);
  if (removed && store.attendances[removed.id]) {
    delete store.attendances[removed.id];
  }
  persistStore();
  const syncRes = removed
    ? await postToAppsScriptBridge({
        action: 'program_delete',
        programId: removed.id,
      })
    : { synced: false };
  res.json({ ok: true, syncedToSheet: syncRes.synced, syncWarning: syncRes.error });
});

// ---- Program Attendance (QR Check-in) Routes ----

app.get('/api/programs/:id/attendance', requireFullSession, async (req, res) => {
  await hydrateAppDataFromSheet(false);
  const program = store.programs.find((p) => p.id === req.params.id);
  if (!program) {
    res.status(404).json({ error: 'Program tidak ditemukan.' });
    return;
  }
  const attendances = store.attendances[program.id] || [];
  res.json({ attendances });
});

app.post(
  '/api/programs/:id/attendance',
  requireFullSession,
  async (req: AuthenticatedRequest, res) => {
    const program = store.programs.find((p) => p.id === req.params.id);
    if (!program) {
      res.status(404).json({ error: 'Program tidak ditemukan.' });
      return;
    }

    const b = req.body || {};
    const memberKey = sanitizeText(b.memberKey, 140);
    const namaLengkap = sanitizeText(b.namaLengkap, 160);
    const nia = sanitizeText(b.nia, 64);

    if (!memberKey || !namaLengkap) {
      res.status(400).json({ error: 'Identitas peserta tidak lengkap.' });
      return;
    }

    if (!store.attendances[program.id]) {
      store.attendances[program.id] = [];
    }
    const list = store.attendances[program.id];
    const niaNorm = nia.toUpperCase();
    const existing = list.find(
      (item) =>
        item.memberKey === memberKey ||
        (niaNorm && item.nia.trim().toUpperCase() === niaNorm)
    );

    if (existing) {
      res.json({ duplicate: true, record: existing });
      return;
    }

    const method: 'qr' | 'manual' = b.method === 'manual' ? 'manual' : 'qr';
    const record: StoredAttendance = {
      id: crypto.randomUUID(),
      programId: program.id,
      memberKey,
      nia,
      namaLengkap,
      jenjang: sanitizeText(b.jenjang, 60),
      kodeUpa: sanitizeText(b.kodeUpa, 60),
      wilayah: sanitizeText(b.wilayah, 160),
      method,
      inTarget: Boolean(b.inTarget),
      checkedInAt: new Date().toISOString(),
      checkedInBy: req.session!.displayName,
    };

    list.unshift(record);
    persistStore();
    const syncRes = await postToAppsScriptBridge({
      action: 'attendance_add',
      record,
    });

    recordLog({
      username: req.session!.username,
      displayName: req.session!.displayName,
      role: req.session!.role,
      action: method === 'qr' ? 'Absensi QR' : 'Absensi Manual',
      detail: `Check-in "${namaLengkap}"${nia ? ` (${nia})` : ''} pada program "${program.title}".`,
      req,
    });

    res.status(201).json({
      duplicate: false,
      record,
      syncedToSheet: syncRes.synced,
      syncWarning: syncRes.error,
    });
  }
);

app.delete(
  '/api/programs/:id/attendance/:attendanceId',
  requireFullSession,
  async (req: AuthenticatedRequest, res) => {
    const program = store.programs.find((p) => p.id === req.params.id);
    if (!program) {
      res.status(404).json({ error: 'Program tidak ditemukan.' });
      return;
    }
    const list = store.attendances[program.id] || [];
    const idx = list.findIndex((a) => a.id === req.params.attendanceId);
    if (idx < 0) {
      res.status(404).json({ error: 'Data absensi tidak ditemukan.' });
      return;
    }
    const target = list[idx];
    if (
      req.session!.role !== 'admin' &&
      program.ownerId !== req.session!.userId &&
      target.checkedInBy !== req.session!.displayName
    ) {
      res.status(403).json({ error: 'Anda tidak memiliki izin menghapus absensi ini.' });
      return;
    }
    list.splice(idx, 1);
    persistStore();
    const syncRes = await postToAppsScriptBridge({
      action: 'attendance_delete',
      attendanceId: target.id,
    });
    res.json({ ok: true, syncedToSheet: syncRes.synced, syncWarning: syncRes.error });
  }
);

const VALID_REPORT_CATS = ['Kajian & Pembinaan', 'Rapat Koordinasi', 'Sosial & Bakti', 'Pelatihan', 'Silaturahmi', 'Lainnya'];
const VALID_REPORT_STATUSES = ['Draft', 'Terkirim', 'Selesai'];

app.get('/api/reports', requireFullSession, (_req, res) => {
  res.json({ reports: store.reports });
});

app.post('/api/reports', requireFullSession, (req: AuthenticatedRequest, res) => {
  const b = req.body || {};
  const title = sanitizeText(b.title, 140);
  if (title.length < 2) {
    res.status(400).json({ error: 'Nama kegiatan minimal 2 karakter.' });
    return;
  }
  const date = String(b.date || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    res.status(400).json({ error: 'Format tanggal kegiatan tidak valid.' });
    return;
  }
  const docUrl = sanitizeText(b.documentationUrl, 500);
  if (!isSafeHttpUrl(docUrl)) {
    res.status(400).json({ error: 'Tautan dokumentasi harus diawali http:// atau https://' });
    return;
  }
  const now = new Date().toISOString();
  const item: StoredActivityReport = {
    id: crypto.randomUUID(),
    title,
    category: VALID_REPORT_CATS.includes(b.category) ? b.category : 'Lainnya',
    date,
    kecamatan: sanitizeText(b.kecamatan, 100),
    kodeUpa: sanitizeText(b.kodeUpa, 80),
    location: sanitizeText(b.location, 160),
    attendeesCount: Math.max(0, Math.min(100000, Math.round(Number(b.attendeesCount) || 0))),
    pic: sanitizeText(b.pic, 120),
    summary: sanitizeText(b.summary, 2000),
    documentationUrl: docUrl,
    status: VALID_REPORT_STATUSES.includes(b.status) ? b.status : 'Terkirim',
    programId: sanitizeText(b.programId, 128),
    ownerId: req.session!.userId,
    ownerName: req.session!.displayName,
    createdAt: now,
    updatedAt: now,
  };
  store.reports.unshift(item);
  persistStore();
  res.status(201).json({ report: item });
});

app.put('/api/reports/:id', requireFullSession, (req: AuthenticatedRequest, res) => {
  const item = store.reports.find((r) => r.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: 'Laporan tidak ditemukan.' });
    return;
  }
  if (req.session!.role !== 'admin' && item.ownerId !== req.session!.userId) {
    res.status(403).json({ error: 'Anda tidak memiliki izin mengubah laporan ini.' });
    return;
  }
  const b = req.body || {};
  const title = sanitizeText(b.title, 140);
  if (title.length < 2) {
    res.status(400).json({ error: 'Nama kegiatan minimal 2 karakter.' });
    return;
  }
  const date = String(b.date || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    res.status(400).json({ error: 'Format tanggal kegiatan tidak valid.' });
    return;
  }
  const docUrl = sanitizeText(b.documentationUrl, 500);
  if (!isSafeHttpUrl(docUrl)) {
    res.status(400).json({ error: 'Tautan dokumentasi harus diawali http:// atau https://' });
    return;
  }
  item.title = title;
  item.category = VALID_REPORT_CATS.includes(b.category) ? b.category : 'Lainnya';
  item.date = date;
  item.kecamatan = sanitizeText(b.kecamatan, 100);
  item.kodeUpa = sanitizeText(b.kodeUpa, 80);
  item.location = sanitizeText(b.location, 160);
  item.attendeesCount = Math.max(0, Math.min(100000, Math.round(Number(b.attendeesCount) || 0)));
  item.pic = sanitizeText(b.pic, 120);
  item.summary = sanitizeText(b.summary, 2000);
  item.documentationUrl = docUrl;
  item.status = VALID_REPORT_STATUSES.includes(b.status) ? b.status : 'Terkirim';
  item.programId = sanitizeText(b.programId, 128);
  item.updatedAt = new Date().toISOString();
  persistStore();
  res.json({ report: item });
});

app.delete('/api/reports/:id', requireFullSession, (req: AuthenticatedRequest, res) => {
  const idx = store.reports.findIndex((r) => r.id === req.params.id);
  if (idx < 0) {
    res.status(404).json({ error: 'Laporan tidak ditemukan.' });
    return;
  }
  if (req.session!.role !== 'admin' && store.reports[idx].ownerId !== req.session!.userId) {
    res.status(403).json({ error: 'Anda tidak memiliki izin menghapus laporan ini.' });
    return;
  }
  store.reports.splice(idx, 1);
  persistStore();
  res.json({ ok: true });
});

app.get('/api/member-updates', requireFullSession, (_req, res) => {
  res.json({ updates: Object.values(store.memberUpdates) });
});

app.post('/api/member-updates', requireFullSession, (req: AuthenticatedRequest, res) => {
  const b = req.body || {};
  const memberKey = String(b.memberKey || '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
  if (!memberKey) {
    res.status(400).json({ error: 'Identitas anggota tidak valid.' });
    return;
  }
  const existing = store.memberUpdates[memberKey];
  const now = new Date().toISOString();
  const entry: StoredMemberUpdate = {
    memberKey,
    nia: sanitizeText(b.nia, 60),
    namaLengkap: sanitizeText(b.namaLengkap, 160),
    alamatLengkapTinggal: sanitizeText(b.alamatLengkapTinggal, 300),
    rtTinggal: sanitizeText(b.rtTinggal, 10),
    rwTinggal: sanitizeText(b.rwTinggal, 10),
    kodeAlamatTinggal: sanitizeText(b.kodeAlamatTinggal, 60),
    kelurahanTinggal: sanitizeText(b.kelurahanTinggal, 100),
    kecamatanTinggal: sanitizeText(b.kecamatanTinggal, 100),
    kabKotaTinggal: sanitizeText(b.kabKotaTinggal, 100),
    provinsiTinggal: sanitizeText(b.provinsiTinggal, 100),
    kelurahanKtp: sanitizeText(b.kelurahanKtp, 100),
    kecamatanKtp: sanitizeText(b.kecamatanKtp, 100),
    kabKotaKtp: sanitizeText(b.kabKotaKtp, 100),
    provinsiKtp: sanitizeText(b.provinsiKtp, 100),
    pekerjaan: sanitizeText(b.pekerjaan, 120),
    penghasilan: sanitizeText(b.penghasilan, 120),
    pendidikan: sanitizeText(b.pendidikan, 120),
    asuransiKesehatan: sanitizeText(b.asuransiKesehatan, 120),
    noHp: sanitizeText(b.noHp, 40),
    email: sanitizeText(b.email, 160),
    catatan: sanitizeText(b.catatan, 500),
    updatedByUid: req.session!.userId,
    updatedByName: req.session!.displayName,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };
  store.memberUpdates[memberKey] = entry;
  persistStore();
  res.json({ update: entry });
});

app.delete('/api/member-updates/:memberKey', requireFullSession, (req: AuthenticatedRequest, res) => {
  const key = String(req.params.memberKey || '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
  const existing = store.memberUpdates[key];
  if (!existing) {
    res.json({ ok: true });
    return;
  }
  if (req.session!.role !== 'admin' && existing.updatedByUid !== req.session!.userId) {
    res.status(403).json({ error: 'Anda tidak memiliki izin menghapus catatan ini.' });
    return;
  }
  delete store.memberUpdates[key];
  persistStore();
  res.json({ ok: true });
});

// ---- Vite / Static Frontend Serving ----

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Endpoint tidak ditemukan.' });
        return;
      }
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Cafepintar server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

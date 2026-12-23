import type {
  ActivityReportCategory,
  ActivityReportDoc,
  ActivityReportStatus,
  CommunityProgramDoc,
  MemberUpdateDoc,
  ProgramAttendanceDoc,
  ProgramCategory,
  ProgramPriority,
  ProgramStatus,
} from '../types/community';

export type AppUserRole = 'admin' | 'user';
export type AppAccessScope = 'all' | 'directory';

export interface AppUser {
  id: string;
  username: string;
  displayName: string;
  role: AppUserRole;
  accessScope: AppAccessScope;
  mustChangePassword: boolean;
}

export interface ManagedUserRecord {
  id: string;
  username: string;
  displayName: string;
  role: AppUserRole;
  accessScope: AppAccessScope;
  mustChangePassword: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  lastLoginAt: string | null;
}

export interface AdminAccountInfo {
  id: string;
  username: string;
  displayName: string;
  role: 'admin';
  accessScope: 'all';
  managedByEnv: boolean;
  lastLoginAt: string | null;
}

export interface AccessLogRecord {
  id: string;
  timestamp: string;
  username: string;
  displayName: string;
  role: AppUserRole | 'guest';
  action: string;
  detail: string;
  ip: string;
  userAgent: string;
}

export interface ServerAppSettings {
  appsScriptUrl: string;
  defaultSpreadsheetId: string;
  updatedAt: string | null;
  updatedBy: string | null;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

// Memory-only session token (never stored in localStorage / sessionStorage)
let inMemoryToken: string | null = null;

export function getSessionToken(): string | null {
  return inMemoryToken;
}

export function setSessionToken(token: string | null): void {
  inMemoryToken = token;
}

async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  explicitToken?: string | null
): Promise<T> {
  const token = explicitToken !== undefined ? explicitToken : inMemoryToken;
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> | undefined),
  };
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(path, { ...options, headers });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  if (text) {
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      json = {};
    }
  }
  if (!res.ok) {
    const msg =
      typeof json.error === 'string' && json.error
        ? json.error
        : `Terjadi kendala pada server (kode ${res.status}).`;
    const code = typeof json.code === 'string' ? json.code : undefined;
    throw new ApiError(msg, res.status, code);
  }
  return json as T;
}

// ---- Auth ----

export async function fetchAuthStatus(): Promise<{
  adminSetupRequired: boolean;
  envAdminConfigured: boolean;
}> {
  return apiFetch('/api/auth/status', { method: 'GET' }, null);
}

export async function setupInitialAdmin(password: string): Promise<{
  token: string;
  user: AppUser;
}> {
  const data = await apiFetch<{ token: string; user: AppUser }>(
    '/api/auth/setup-admin',
    {
      method: 'POST',
      body: JSON.stringify({ password }),
    },
    null
  );
  setSessionToken(data.token);
  return data;
}

export async function loginWithPassword(
  username: string,
  password: string
): Promise<{ token: string; user: AppUser }> {
  const data = await apiFetch<{ token: string; user: AppUser }>(
    '/api/auth/login',
    {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    },
    null
  );
  setSessionToken(data.token);
  return data;
}

export async function logoutSession(): Promise<void> {
  try {
    if (inMemoryToken) {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    }
  } catch {
    // Always clear client memory even if server session already expired
  } finally {
    setSessionToken(null);
  }
}

export async function changeOwnPassword(
  currentPassword: string,
  newPassword: string
): Promise<{ user: AppUser }> {
  return apiFetch<{ user: AppUser }>('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}

// ---- Admin: Users, Logs & Settings ----

export async function fetchAdminUsers(): Promise<{
  adminAccount: AdminAccountInfo;
  users: ManagedUserRecord[];
}> {
  return apiFetch('/api/admin/users', { method: 'GET' });
}

export async function createManagedUser(input: {
  username: string;
  displayName: string;
  password: string;
  role: AppUserRole;
  accessScope: AppAccessScope;
}): Promise<{ user: ManagedUserRecord }> {
  return apiFetch('/api/admin/users', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function resetManagedUserPassword(
  userId: string,
  newPassword: string
): Promise<{ user: ManagedUserRecord }> {
  return apiFetch(`/api/admin/users/${encodeURIComponent(userId)}/reset-password`, {
    method: 'POST',
    body: JSON.stringify({ newPassword }),
  });
}

export async function deleteManagedUser(userId: string): Promise<void> {
  await apiFetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
  });
}

export async function fetchAccessLogs(): Promise<{ logs: AccessLogRecord[] }> {
  return apiFetch('/api/admin/logs', { method: 'GET' });
}

export async function clearAccessLogs(): Promise<{ logs: AccessLogRecord[] }> {
  return apiFetch('/api/admin/logs', { method: 'DELETE' });
}

export async function fetchAdminSettings(): Promise<{
  settings: ServerAppSettings;
}> {
  return apiFetch('/api/admin/settings', { method: 'GET' });
}

export async function saveAdminSettings(input: {
  appsScriptUrl: string;
  defaultSpreadsheetId?: string;
}): Promise<{ settings: ServerAppSettings }> {
  return apiFetch('/api/admin/settings', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function fetchPublicSheetConfig(): Promise<{
  defaultSpreadsheetId: string;
  hasAppsScriptBridge: boolean;
  appsScriptUrl: string;
}> {
  return apiFetch('/api/sheet-config', { method: 'GET' });
}

export async function fetchServerSheetData(spreadsheetId?: string): Promise<{
  source: string;
  spreadsheetId: string;
  title: string;
  tabs: Array<{ title: string; values: string[][] }>;
}> {
  const qs = spreadsheetId
    ? `?spreadsheetId=${encodeURIComponent(spreadsheetId)}`
    : '';
  return apiFetch(`/api/sheet-data${qs}`, { method: 'GET' });
}

export async function writeSheetViaServerBridge(
  payload: Record<string, unknown>
): Promise<{
  ok: boolean;
  message: string;
  tabTitle?: string;
  rowNumber?: number;
  updatedFields?: string[];
  addedColumns?: string[];
}> {
  return apiFetch('/api/sheet-write', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// ---- Programs, Reports, Member Updates (Server-backed) ----

function toDate(val: unknown): Date | null {
  if (!val) return null;
  const d = new Date(String(val));
  return Number.isNaN(d.getTime()) ? null : d;
}

function mapProgram(raw: Record<string, unknown>): CommunityProgramDoc {
  return {
    id: String(raw.id ?? ''),
    title: String(raw.title ?? ''),
    category: (raw.category as ProgramCategory) ?? 'Pendataan',
    priority: (raw.priority as ProgramPriority) ?? 'Sedang',
    status: (raw.status as ProgramStatus) ?? 'Rencana',
    description: String(raw.description ?? ''),
    targetAudience: String(raw.targetAudience ?? ''),
    targetJenjangs: Array.isArray(raw.targetJenjangs)
      ? raw.targetJenjangs.map(String)
      : [],
    targetMemberIds: Array.isArray(raw.targetMemberIds)
      ? raw.targetMemberIds.map(String)
      : [],
    targetMemberNames: Array.isArray(raw.targetMemberNames)
      ? raw.targetMemberNames.map(String)
      : [],
    targetCount: Number(raw.targetCount ?? 0),
    targetDate: String(raw.targetDate ?? ''),
    location: String(raw.location ?? ''),
    pic: String(raw.pic ?? ''),
    ownerId: String(raw.ownerId ?? ''),
    ownerName: String(raw.ownerName ?? ''),
    attendanceCount:
      typeof raw.attendanceCount === 'number' ? raw.attendanceCount : 0,
    createdAt: toDate(raw.createdAt),
    updatedAt: toDate(raw.updatedAt),
  };
}

function mapAttendance(raw: Record<string, unknown>): ProgramAttendanceDoc {
  return {
    id: String(raw.id ?? ''),
    programId: String(raw.programId ?? ''),
    memberKey: String(raw.memberKey ?? ''),
    nia: String(raw.nia ?? ''),
    namaLengkap: String(raw.namaLengkap ?? ''),
    jenjang: String(raw.jenjang ?? ''),
    kodeUpa: String(raw.kodeUpa ?? ''),
    wilayah: String(raw.wilayah ?? ''),
    method: raw.method === 'manual' ? 'manual' : 'qr',
    inTarget: Boolean(raw.inTarget),
    checkedInAt: toDate(raw.checkedInAt),
    checkedInBy: String(raw.checkedInBy ?? ''),
  };
}

function mapReport(raw: Record<string, unknown>): ActivityReportDoc {
  return {
    id: String(raw.id ?? ''),
    title: String(raw.title ?? ''),
    category: (raw.category as ActivityReportCategory) ?? 'Kajian & Pembinaan',
    date: String(raw.date ?? ''),
    kecamatan: String(raw.kecamatan ?? ''),
    kodeUpa: String(raw.kodeUpa ?? ''),
    location: String(raw.location ?? ''),
    attendeesCount: Number(raw.attendeesCount ?? 0),
    pic: String(raw.pic ?? ''),
    summary: String(raw.summary ?? ''),
    documentationUrl: String(raw.documentationUrl ?? ''),
    status: (raw.status as ActivityReportStatus) ?? 'Terkirim',
    programId: String(raw.programId ?? ''),
    ownerId: String(raw.ownerId ?? ''),
    ownerName: String(raw.ownerName ?? ''),
    createdAt: toDate(raw.createdAt),
    updatedAt: toDate(raw.updatedAt),
  };
}

function mapMemberUpdate(raw: Record<string, unknown>): MemberUpdateDoc {
  return {
    memberKey: String(raw.memberKey ?? ''),
    nia: String(raw.nia ?? ''),
    namaLengkap: String(raw.namaLengkap ?? ''),
    alamatLengkapTinggal: String(raw.alamatLengkapTinggal ?? ''),
    rtTinggal: String(raw.rtTinggal ?? ''),
    rwTinggal: String(raw.rwTinggal ?? ''),
    kodeAlamatTinggal: String(raw.kodeAlamatTinggal ?? ''),
    kelurahanTinggal: String(raw.kelurahanTinggal ?? ''),
    kecamatanTinggal: String(raw.kecamatanTinggal ?? ''),
    kabKotaTinggal: String(raw.kabKotaTinggal ?? ''),
    provinsiTinggal: String(raw.provinsiTinggal ?? ''),
    kelurahanKtp: String(raw.kelurahanKtp ?? ''),
    kecamatanKtp: String(raw.kecamatanKtp ?? ''),
    kabKotaKtp: String(raw.kabKotaKtp ?? ''),
    provinsiKtp: String(raw.provinsiKtp ?? ''),
    pekerjaan: String(raw.pekerjaan ?? ''),
    penghasilan: String(raw.penghasilan ?? ''),
    pendidikan: String(raw.pendidikan ?? ''),
    asuransiKesehatan: String(raw.asuransiKesehatan ?? ''),
    noHp: String(raw.noHp ?? ''),
    email: String(raw.email ?? ''),
    catatan: String(raw.catatan ?? ''),
    updatedByUid: String(raw.updatedByUid ?? ''),
    updatedByName: String(raw.updatedByName ?? ''),
    createdAt: toDate(raw.createdAt),
    updatedAt: toDate(raw.updatedAt),
  };
}

export interface ProgramsPersistenceStatus {
  connected: boolean;
  source: 'env' | 'settings' | 'none';
  lastHydratedAt: string | null;
  lastError: string | null;
  localProgramsCount: number;
  localAttendanceCount: number;
}

export async function fetchProgramsPersistenceStatus(): Promise<ProgramsPersistenceStatus> {
  return apiFetch<ProgramsPersistenceStatus>('/api/programs/persistence-status', {
    method: 'GET',
  });
}

export async function syncProgramsToSheet(): Promise<{
  ok: boolean;
  syncedPrograms: number;
  syncedAttendance: number;
  warning?: string;
}> {
  return apiFetch('/api/programs/sync-to-sheet', { method: 'POST' });
}

export async function listServerPrograms(
  refresh = false
): Promise<CommunityProgramDoc[]> {
  const qs = refresh ? '?refresh=1' : '';
  const data = await apiFetch<{ programs: Record<string, unknown>[] }>(
    `/api/programs${qs}`,
    { method: 'GET' }
  );
  return (data.programs || []).map(mapProgram);
}

export async function createServerProgram(
  input: Record<string, unknown>
): Promise<CommunityProgramDoc> {
  const data = await apiFetch<{ program: Record<string, unknown> }>(
    '/api/programs',
    { method: 'POST', body: JSON.stringify(input) }
  );
  return mapProgram(data.program);
}

export async function updateServerProgram(
  id: string,
  input: Record<string, unknown>
): Promise<CommunityProgramDoc> {
  const data = await apiFetch<{ program: Record<string, unknown> }>(
    `/api/programs/${encodeURIComponent(id)}`,
    { method: 'PUT', body: JSON.stringify(input) }
  );
  return mapProgram(data.program);
}

export async function patchServerProgramStatus(
  id: string,
  status: ProgramStatus
): Promise<CommunityProgramDoc> {
  const data = await apiFetch<{ program: Record<string, unknown> }>(
    `/api/programs/${encodeURIComponent(id)}/status`,
    { method: 'PATCH', body: JSON.stringify({ status }) }
  );
  return mapProgram(data.program);
}

export async function deleteServerProgram(id: string): Promise<void> {
  await apiFetch(`/api/programs/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function listServerProgramAttendance(
  programId: string
): Promise<ProgramAttendanceDoc[]> {
  const data = await apiFetch<{ attendances: Record<string, unknown>[] }>(
    `/api/programs/${encodeURIComponent(programId)}/attendance`,
    { method: 'GET' }
  );
  return (data.attendances || []).map(mapAttendance);
}

export async function recordServerProgramAttendance(
  programId: string,
  payload: {
    memberKey: string;
    nia: string;
    namaLengkap: string;
    jenjang: string;
    kodeUpa: string;
    wilayah: string;
    method: 'qr' | 'manual';
    inTarget: boolean;
  }
): Promise<{ duplicate: boolean; record: ProgramAttendanceDoc }> {
  const data = await apiFetch<{
    duplicate: boolean;
    record: Record<string, unknown>;
  }>(`/api/programs/${encodeURIComponent(programId)}/attendance`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return {
    duplicate: Boolean(data.duplicate),
    record: mapAttendance(data.record),
  };
}

export async function deleteServerProgramAttendance(
  programId: string,
  attendanceId: string
): Promise<void> {
  await apiFetch(
    `/api/programs/${encodeURIComponent(programId)}/attendance/${encodeURIComponent(attendanceId)}`,
    { method: 'DELETE' }
  );
}

export async function listServerReports(): Promise<ActivityReportDoc[]> {
  const data = await apiFetch<{ reports: Record<string, unknown>[] }>(
    '/api/reports',
    { method: 'GET' }
  );
  return (data.reports || []).map(mapReport);
}

export async function createServerReport(
  input: Record<string, unknown>
): Promise<ActivityReportDoc> {
  const data = await apiFetch<{ report: Record<string, unknown> }>(
    '/api/reports',
    { method: 'POST', body: JSON.stringify(input) }
  );
  return mapReport(data.report);
}

export async function updateServerReport(
  id: string,
  input: Record<string, unknown>
): Promise<ActivityReportDoc> {
  const data = await apiFetch<{ report: Record<string, unknown> }>(
    `/api/reports/${encodeURIComponent(id)}`,
    { method: 'PUT', body: JSON.stringify(input) }
  );
  return mapReport(data.report);
}

export async function deleteServerReport(id: string): Promise<void> {
  await apiFetch(`/api/reports/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function listServerMemberUpdates(): Promise<Map<string, MemberUpdateDoc>> {
  const data = await apiFetch<{ updates: Record<string, unknown>[] }>(
    '/api/member-updates',
    { method: 'GET' }
  );
  const map = new Map<string, MemberUpdateDoc>();
  for (const raw of data.updates || []) {
    const doc = mapMemberUpdate(raw);
    if (doc.memberKey) map.set(doc.memberKey, doc);
  }
  return map;
}

export async function saveServerMemberUpdate(
  input: Record<string, unknown>
): Promise<MemberUpdateDoc> {
  const data = await apiFetch<{ update: Record<string, unknown> }>(
    '/api/member-updates',
    { method: 'POST', body: JSON.stringify(input) }
  );
  return mapMemberUpdate(data.update);
}

export async function deleteServerMemberUpdate(memberKey: string): Promise<void> {
  await apiFetch(`/api/member-updates/${encodeURIComponent(memberKey)}`, {
    method: 'DELETE',
  });
}

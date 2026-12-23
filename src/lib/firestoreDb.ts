import { getApps, getApp, initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  ActivityReportCategory,
  ActivityReportDoc,
  ActivityReportStatus,
  CommunityProgramDoc,
  Member,
  MemberUpdateDoc,
  ProgramCategory,
  ProgramPriority,
  ProgramStatus,
} from '../types/community';

export const ADMIN_EMAIL = 'cafepintarreborn@gmail.com';

export const PROGRAM_CATEGORIES: ProgramCategory[] = [
  'Aktivasi',
  'Pembinaan',
  'Kepemimpinan',
  'Kesejahteraan',
  'Pendataan',
  'Sosial',
];
export const PROGRAM_PRIORITIES: ProgramPriority[] = [
  'Tinggi',
  'Sedang',
  'Terjadwal',
];
export const PROGRAM_STATUSES: ProgramStatus[] = [
  'Rencana',
  'Berjalan',
  'Selesai',
  'Ditunda',
];

export const REPORT_CATEGORIES: ActivityReportCategory[] = [
  'Kajian & Pembinaan',
  'Rapat Koordinasi',
  'Sosial & Bakti',
  'Pelatihan',
  'Silaturahmi',
  'Lainnya',
];
export const REPORT_STATUSES: ActivityReportStatus[] = [
  'Draft',
  'Terkirim',
  'Selesai',
];

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: Array<{
      providerId?: string | null;
      email?: string | null;
    }>;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

function toDateOrNull(val: unknown): Date | null {
  if (val instanceof Timestamp) return val.toDate();
  if (val instanceof Date) return val;
  return null;
}

function clampString(val: string, max: number): string {
  return val.trim().slice(0, max);
}

function clampNumber(val: number, min = 0, max = 100000): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function isSafeHttpUrl(url: string): boolean {
  const s = url.trim();
  if (!s) return true;
  return /^https?:\/\/.+/i.test(s);
}

export function isCurrentUserAdmin(): boolean {
  const user = auth.currentUser;
  return Boolean(user?.emailVerified && user.email === ADMIN_EMAIL);
}

// ---- Programs CRUD & Subscription ----

export function subscribePrograms(
  uid: string,
  isAdminUser: boolean,
  onData: (items: CommunityProgramDoc[]) => void,
  onError: (message: string) => void
): Unsubscribe {
  const path = 'programs';
  const q = isAdminUser
    ? query(collection(db, path), limit(100))
    : query(collection(db, path), where('ownerId', '==', uid), limit(100));

  return onSnapshot(
    q,
    (snap) => {
      const items: CommunityProgramDoc[] = snap.docs.map((d) => {
        const raw = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          title: String(raw.title ?? ''),
          category: (raw.category as ProgramCategory) ?? 'Pembinaan',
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
          createdAt: toDateOrNull(raw.createdAt),
          updatedAt: toDateOrNull(raw.updatedAt),
        };
      });
      items.sort(
        (a, b) =>
          (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0)
      );
      onData(items);
    },
    (err) => {
      onError('Gagal memuat daftar program dari database.');
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch {
        // Error already logged cleanly
      }
    }
  );
}

export interface ProgramInput {
  title: string;
  category: ProgramCategory;
  priority: ProgramPriority;
  status: ProgramStatus;
  description: string;
  targetAudience: string;
  targetJenjangs: string[];
  targetMemberIds: string[];
  targetMemberNames: string[];
  targetCount: number;
  targetDate: string;
  location: string;
  pic: string;
}

const ALLOWED_JENJANGS = [
  'PRATAMA',
  'MUDA',
  'MADYA',
  'DEWASA',
  'UTAMA',
  'BELUM DITETAPKAN',
  'PEMBINA_PEMBIMBING',
];

function sanitizeTargetArrays(input: ProgramInput) {
  const targetJenjangs = Array.from(
    new Set(
      (input.targetJenjangs ?? []).filter((j) => ALLOWED_JENJANGS.includes(j))
    )
  ).slice(0, 10);
  const targetMemberIds = Array.from(
    new Set((input.targetMemberIds ?? []).map((id) => id.trim()).filter(Boolean))
  ).slice(0, 200);
  const targetMemberNames = (input.targetMemberNames ?? [])
    .map((n) => clampString(n, 120))
    .filter(Boolean)
    .slice(0, 200);
  return { targetJenjangs, targetMemberIds, targetMemberNames };
}

export async function createProgram(input: ProgramInput): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Silakan masuk terlebih dahulu.');

  const title = clampString(input.title, 120);
  if (title.length < 2) {
    throw new Error('Nama program minimal 2 karakter.');
  }
  const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(input.targetDate.trim())
    ? input.targetDate.trim()
    : '';
  const { targetJenjangs, targetMemberIds, targetMemberNames } =
    sanitizeTargetArrays(input);

  const path = 'programs';
  try {
    await addDoc(collection(db, path), {
      title,
      category: PROGRAM_CATEGORIES.includes(input.category)
        ? input.category
        : 'Pembinaan',
      priority: PROGRAM_PRIORITIES.includes(input.priority)
        ? input.priority
        : 'Sedang',
      status: PROGRAM_STATUSES.includes(input.status)
        ? input.status
        : 'Rencana',
      description: clampString(input.description, 1000),
      targetAudience: clampString(input.targetAudience, 200),
      targetJenjangs,
      targetMemberIds,
      targetMemberNames,
      targetCount: clampNumber(input.targetCount),
      targetDate,
      location: clampString(input.location, 160),
      pic: clampString(input.pic, 120),
      ownerId: user.uid,
      ownerName: clampString(user.displayName || 'Pengurus', 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateProgram(
  programId: string,
  input: ProgramInput
): Promise<void> {
  const title = clampString(input.title, 120);
  if (title.length < 2) {
    throw new Error('Nama program minimal 2 karakter.');
  }
  const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(input.targetDate.trim())
    ? input.targetDate.trim()
    : '';
  const { targetJenjangs, targetMemberIds, targetMemberNames } =
    sanitizeTargetArrays(input);

  const path = `programs/${programId}`;
  try {
    await updateDoc(doc(db, 'programs', programId), {
      title,
      category: PROGRAM_CATEGORIES.includes(input.category)
        ? input.category
        : 'Pembinaan',
      priority: PROGRAM_PRIORITIES.includes(input.priority)
        ? input.priority
        : 'Sedang',
      status: PROGRAM_STATUSES.includes(input.status)
        ? input.status
        : 'Rencana',
      description: clampString(input.description, 1000),
      targetAudience: clampString(input.targetAudience, 200),
      targetJenjangs,
      targetMemberIds,
      targetMemberNames,
      targetCount: clampNumber(input.targetCount),
      targetDate,
      location: clampString(input.location, 160),
      pic: clampString(input.pic, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateProgramStatus(
  programId: string,
  status: ProgramStatus
): Promise<void> {
  const path = `programs/${programId}`;
  try {
    await updateDoc(doc(db, 'programs', programId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteProgram(programId: string): Promise<void> {
  const path = `programs/${programId}`;
  try {
    await deleteDoc(doc(db, 'programs', programId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---- Activity Reports CRUD & Subscription ----

export function subscribeActivityReports(
  uid: string,
  isAdminUser: boolean,
  onData: (items: ActivityReportDoc[]) => void,
  onError: (message: string) => void
): Unsubscribe {
  const path = 'activityReports';
  const q = isAdminUser
    ? query(collection(db, path), limit(150))
    : query(collection(db, path), where('ownerId', '==', uid), limit(150));

  return onSnapshot(
    q,
    (snap) => {
      const items: ActivityReportDoc[] = snap.docs.map((d) => {
        const raw = d.data() as Record<string, unknown>;
        return {
          id: d.id,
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
          createdAt: toDateOrNull(raw.createdAt),
          updatedAt: toDateOrNull(raw.updatedAt),
        };
      });
      items.sort((a, b) => b.date.localeCompare(a.date));
      onData(items);
    },
    (err) => {
      onError('Gagal memuat laporan kegiatan dari database.');
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch {
        // Error already logged cleanly
      }
    }
  );
}

export interface ActivityReportInput {
  title: string;
  category: ActivityReportCategory;
  date: string;
  kecamatan: string;
  kodeUpa: string;
  location: string;
  attendeesCount: number;
  pic: string;
  summary: string;
  documentationUrl: string;
  status: ActivityReportStatus;
  programId: string;
}

export async function createActivityReport(
  input: ActivityReportInput
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Silakan masuk terlebih dahulu.');

  const title = clampString(input.title, 140);
  if (title.length < 2) {
    throw new Error('Nama kegiatan minimal 2 karakter.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date.trim())) {
    throw new Error('Format tanggal kegiatan tidak valid.');
  }
  const docUrl = clampString(input.documentationUrl, 500);
  if (!isSafeHttpUrl(docUrl)) {
    throw new Error('Tautan dokumentasi harus diawali http:// atau https://');
  }
  const programId = /^[a-zA-Z0-9_-]*$/.test(input.programId.trim())
    ? input.programId.trim().slice(0, 128)
    : '';

  const path = 'activityReports';
  try {
    await addDoc(collection(db, path), {
      title,
      category: REPORT_CATEGORIES.includes(input.category)
        ? input.category
        : 'Lainnya',
      date: input.date.trim(),
      kecamatan: clampString(input.kecamatan, 100),
      kodeUpa: clampString(input.kodeUpa, 80),
      location: clampString(input.location, 160),
      attendeesCount: clampNumber(input.attendeesCount),
      pic: clampString(input.pic, 120),
      summary: clampString(input.summary, 2000),
      documentationUrl: docUrl,
      status: REPORT_STATUSES.includes(input.status)
        ? input.status
        : 'Terkirim',
      programId,
      ownerId: user.uid,
      ownerName: clampString(user.displayName || 'Pengurus', 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateActivityReport(
  reportId: string,
  input: ActivityReportInput
): Promise<void> {
  const title = clampString(input.title, 140);
  if (title.length < 2) {
    throw new Error('Nama kegiatan minimal 2 karakter.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date.trim())) {
    throw new Error('Format tanggal kegiatan tidak valid.');
  }
  const docUrl = clampString(input.documentationUrl, 500);
  if (!isSafeHttpUrl(docUrl)) {
    throw new Error('Tautan dokumentasi harus diawali http:// atau https://');
  }
  const programId = /^[a-zA-Z0-9_-]*$/.test(input.programId.trim())
    ? input.programId.trim().slice(0, 128)
    : '';

  const path = `activityReports/${reportId}`;
  try {
    await updateDoc(doc(db, 'activityReports', reportId), {
      title,
      category: REPORT_CATEGORIES.includes(input.category)
        ? input.category
        : 'Lainnya',
      date: input.date.trim(),
      kecamatan: clampString(input.kecamatan, 100),
      kodeUpa: clampString(input.kodeUpa, 80),
      location: clampString(input.location, 160),
      attendeesCount: clampNumber(input.attendeesCount),
      pic: clampString(input.pic, 120),
      summary: clampString(input.summary, 2000),
      documentationUrl: docUrl,
      status: REPORT_STATUSES.includes(input.status)
        ? input.status
        : 'Terkirim',
      programId,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteActivityReport(reportId: string): Promise<void> {
  const path = `activityReports/${reportId}`;
  try {
    await deleteDoc(doc(db, 'activityReports', reportId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---- Member Updates (Overlay) CRUD & Subscription ----

export function getMemberKey(member: Pick<Member, 'id' | 'rowIndex'>): string {
  const raw = (member.id || `ROW-${member.rowIndex}`).trim();
  const sanitized = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return sanitized || `ROW_${member.rowIndex}`;
}

export interface MemberUpdateInput {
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
}

export function subscribeMemberUpdates(
  uid: string,
  isAdminUser: boolean,
  onData: (map: Map<string, MemberUpdateDoc>) => void,
  onError: (message: string) => void
): Unsubscribe {
  const path = 'memberUpdates';
  const q = isAdminUser
    ? query(collection(db, path), limit(500))
    : query(collection(db, path), where('updatedByUid', '==', uid), limit(500));

  return onSnapshot(
    q,
    (snap) => {
      const map = new Map<string, MemberUpdateDoc>();
      for (const d of snap.docs) {
        const raw = d.data() as Record<string, unknown>;
        const key = String(raw.memberKey ?? d.id);
        map.set(key, {
          memberKey: key,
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
          createdAt: toDateOrNull(raw.createdAt),
          updatedAt: toDateOrNull(raw.updatedAt),
        });
      }
      onData(map);
    },
    (err) => {
      onError('Gagal memuat pembaruan data anggota dari database.');
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch {
        // Already logged
      }
    }
  );
}

export async function saveMemberUpdate(input: MemberUpdateInput): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Silakan masuk terlebih dahulu.');

  const memberKey = input.memberKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  if (!memberKey) {
    throw new Error('Identitas anggota tidak valid.');
  }

  const ref = doc(db, 'memberUpdates', memberKey);
  const path = `memberUpdates/${memberKey}`;
  try {
    const existingSnap = await getDoc(ref);
    const payload = {
      memberKey,
      nia: clampString(input.nia, 60),
      namaLengkap: clampString(input.namaLengkap, 160),
      alamatLengkapTinggal: clampString(input.alamatLengkapTinggal, 300),
      rtTinggal: clampString(input.rtTinggal, 10),
      rwTinggal: clampString(input.rwTinggal, 10),
      kodeAlamatTinggal: clampString(input.kodeAlamatTinggal, 60),
      kelurahanTinggal: clampString(input.kelurahanTinggal, 100),
      kecamatanTinggal: clampString(input.kecamatanTinggal, 100),
      kabKotaTinggal: clampString(input.kabKotaTinggal, 100),
      provinsiTinggal: clampString(input.provinsiTinggal, 100),
      kelurahanKtp: clampString(input.kelurahanKtp, 100),
      kecamatanKtp: clampString(input.kecamatanKtp, 100),
      kabKotaKtp: clampString(input.kabKotaKtp, 100),
      provinsiKtp: clampString(input.provinsiKtp, 100),
      pekerjaan: clampString(input.pekerjaan, 120),
      penghasilan: clampString(input.penghasilan, 120),
      pendidikan: clampString(input.pendidikan, 120),
      asuransiKesehatan: clampString(input.asuransiKesehatan, 120),
      noHp: clampString(input.noHp, 40),
      email: clampString(input.email, 160),
      catatan: clampString(input.catatan, 500),
      updatedByUid: existingSnap.exists()
        ? isCurrentUserAdmin()
          ? String(existingSnap.data().updatedByUid ?? user.uid)
          : user.uid
        : user.uid,
      updatedByName: clampString(user.displayName || user.email || 'Pengurus', 120),
      updatedAt: serverTimestamp(),
    };

    if (existingSnap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteMemberUpdate(memberKey: string): Promise<void> {
  const path = `memberUpdates/${memberKey}`;
  try {
    await deleteDoc(doc(db, 'memberUpdates', memberKey));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

function isValidPhoneBasic(phone: string): boolean {
  return phone.replace(/\D/g, '').length >= 8;
}

export function applyMemberUpdates(
  members: Member[],
  updates: Map<string, MemberUpdateDoc>
): Member[] {
  if (updates.size === 0) return members;
  return members.map((m) => {
    const key = getMemberKey(m);
    const upd = updates.get(key);
    if (!upd) return m;

    const noHp = upd.noHp || m.noHp;
    const email = upd.email || m.email;
    const pendidikan = upd.pendidikan || m.pendidikan;
    const pekerjaan = upd.pekerjaan || m.pekerjaan;
    const penghasilan = upd.penghasilan || m.penghasilan;
    const asuransiKesehatan = upd.asuransiKesehatan || m.asuransiKesehatan;

    const missingFields: string[] = [];
    if (!isValidPhoneBasic(noHp)) missingFields.push('No HP Valid');
    if (!email) missingFields.push('Email');
    if (!m.golDarah) missingFields.push('Gol Darah');
    if (!pendidikan) missingFields.push('Pendidikan');
    if (!pekerjaan) missingFields.push('Pekerjaan');
    if (!penghasilan) missingFields.push('Penghasilan');
    if (!asuransiKesehatan) missingFields.push('Asuransi Kesehatan');
    if (!m.kodeUpa || !m.namaPembimbing) missingFields.push('Pembinaan & UPA');

    const totalTracked = 8;
    const filledCount = totalTracked - missingFields.length;
    const profileCompleteness = Math.round((filledCount / totalTracked) * 100);

    return {
      ...m,
      noHp,
      email,
      pendidikan,
      pekerjaan,
      penghasilan,
      asuransiKesehatan,
      alamatLengkapTinggal: upd.alamatLengkapTinggal || m.alamatLengkapTinggal || '',
      rtTinggal: upd.rtTinggal || m.rtTinggal || '',
      rwTinggal: upd.rwTinggal || m.rwTinggal || '',
      kodeAlamatTinggal: upd.kodeAlamatTinggal || m.kodeAlamatTinggal,
      kelurahanTinggal: upd.kelurahanTinggal || m.kelurahanTinggal,
      kecamatanTinggal: upd.kecamatanTinggal || m.kecamatanTinggal,
      kabKotaTinggal: upd.kabKotaTinggal || m.kabKotaTinggal,
      provinsiTinggal: upd.provinsiTinggal || m.provinsiTinggal,
      kelurahanKtp: upd.kelurahanKtp || m.kelurahanKtp,
      kecamatanKtp: upd.kecamatanKtp || m.kecamatanKtp,
      kabKotaKtp: upd.kabKotaKtp || m.kabKotaKtp,
      provinsiKtp: upd.provinsiKtp || m.provinsiKtp,
      hasLocalUpdate: true,
      localUpdateCatatan: upd.catatan,
      localUpdatedAt: upd.updatedAt,
      localUpdatedByName: upd.updatedByName,
      profileCompleteness,
      missingFields,
    };
  });
}

// ---- Member Self-Update Submissions (from WA Form Link) ----

export interface SelfUpdateSubmissionInput {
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
  pekerjaan: string;
  penghasilan: string;
  pendidikan: string;
  asuransiKesehatan: string;
  noHp: string;
  email: string;
  catatan: string;
}

export async function submitSelfUpdate(
  input: SelfUpdateSubmissionInput
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Silakan masuk dengan akun Google terlebih dahulu.');

  const memberKey = input.memberKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const namaLengkap = clampString(input.namaLengkap, 160);
  if (!memberKey || !namaLengkap) {
    throw new Error('Identitas dan nama lengkap wajib terisi.');
  }

  const path = 'selfUpdateSubmissions';
  try {
    await addDoc(collection(db, path), {
      memberKey,
      nia: clampString(input.nia, 60),
      namaLengkap,
      alamatLengkapTinggal: clampString(input.alamatLengkapTinggal, 300),
      rtTinggal: clampString(input.rtTinggal, 10),
      rwTinggal: clampString(input.rwTinggal, 10),
      kodeAlamatTinggal: clampString(input.kodeAlamatTinggal, 60),
      kelurahanTinggal: clampString(input.kelurahanTinggal, 100),
      kecamatanTinggal: clampString(input.kecamatanTinggal, 100),
      kabKotaTinggal: clampString(input.kabKotaTinggal, 100),
      provinsiTinggal: clampString(input.provinsiTinggal, 100),
      pekerjaan: clampString(input.pekerjaan, 120),
      penghasilan: clampString(input.penghasilan, 120),
      pendidikan: clampString(input.pendidikan, 120),
      asuransiKesehatan: clampString(input.asuransiKesehatan, 120),
      noHp: clampString(input.noHp, 40),
      email: clampString(input.email, 160),
      catatan: clampString(input.catatan, 500),
      ownerId: user.uid,
      ownerName: clampString(user.displayName || user.email || 'Anggota', 120),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export function subscribeSelfUpdateSubmissions(
  uid: string,
  isAdminUser: boolean,
  onData: (map: Map<string, MemberUpdateDoc>) => void,
  onError: (message: string) => void
): Unsubscribe {
  const path = 'selfUpdateSubmissions';
  const q = isAdminUser
    ? query(collection(db, path), limit(500))
    : query(collection(db, path), where('ownerId', '==', uid), limit(500));

  return onSnapshot(
    q,
    (snap) => {
      const latestByMember = new Map<string, MemberUpdateDoc>();
      for (const d of snap.docs) {
        const raw = d.data() as Record<string, unknown>;
        const key = String(raw.memberKey ?? '');
        if (!key) continue;
        const createdAt = toDateOrNull(raw.createdAt);
        const existing = latestByMember.get(key);
        if (
          existing &&
          (existing.updatedAt?.getTime() ?? 0) >= (createdAt?.getTime() ?? 0)
        ) {
          continue;
        }
        latestByMember.set(key, {
          memberKey: key,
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
          kelurahanKtp: '',
          kecamatanKtp: '',
          kabKotaKtp: '',
          provinsiKtp: '',
          pekerjaan: String(raw.pekerjaan ?? ''),
          penghasilan: String(raw.penghasilan ?? ''),
          pendidikan: String(raw.pendidikan ?? ''),
          asuransiKesehatan: String(raw.asuransiKesehatan ?? ''),
          noHp: String(raw.noHp ?? ''),
          email: String(raw.email ?? ''),
          catatan: String(raw.catatan ?? '') || 'Dikirim mandiri oleh anggota via link WA',
          updatedByUid: String(raw.ownerId ?? ''),
          updatedByName: `${String(raw.ownerName ?? 'Anggota')} (Mandiri)`,
          createdAt,
          updatedAt: createdAt,
        });
      }
      onData(latestByMember);
    },
    (err) => {
      onError('Gagal memuat pengajuan update mandiri anggota.');
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch {
        // Logged
      }
    }
  );
}

export function mergeMemberUpdateMaps(
  adminUpdates: Map<string, MemberUpdateDoc>,
  selfSubmissions: Map<string, MemberUpdateDoc>
): Map<string, MemberUpdateDoc> {
  const merged = new Map<string, MemberUpdateDoc>(adminUpdates);
  for (const [key, sub] of selfSubmissions.entries()) {
    const prev = merged.get(key);
    if (!prev || (sub.updatedAt?.getTime() ?? 0) >= (prev.updatedAt?.getTime() ?? 0)) {
      merged.set(key, {
        ...sub,
        kelurahanKtp: sub.kelurahanKtp || prev?.kelurahanKtp || '',
        kecamatanKtp: sub.kecamatanKtp || prev?.kecamatanKtp || '',
        kabKotaKtp: sub.kabKotaKtp || prev?.kabKotaKtp || '',
        provinsiKtp: sub.provinsiKtp || prev?.provinsiKtp || '',
      });
    }
  }
  return merged;
}

// ---- Allowed Google Accounts for Shared Directory Link ----

export interface DirectoryAccessDoc {
  id: string;
  email: string;
  label: string;
  addedByUid: string;
  addedByName: string;
  createdAt: Date | null;
}

export function subscribeDirectoryAccessList(
  onData: (items: DirectoryAccessDoc[]) => void,
  onError: (message: string) => void
): Unsubscribe {
  const path = 'directoryAccess';
  const q = query(collection(db, path), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const items: DirectoryAccessDoc[] = snap.docs.map((d) => {
        const raw = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          email: String(raw.email ?? ''),
          label: String(raw.label ?? ''),
          addedByUid: String(raw.addedByUid ?? ''),
          addedByName: String(raw.addedByName ?? ''),
          createdAt: toDateOrNull(raw.createdAt),
        };
      });
      items.sort((a, b) => a.email.localeCompare(b.email));
      onData(items);
    },
    (err) => {
      onError('Gagal memuat daftar akun yang diizinkan.');
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch {
        // Logged
      }
    }
  );
}

export async function addDirectoryAccess(
  emailInput: string,
  labelInput: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Silakan masuk sebagai admin terlebih dahulu.');

  const email = emailInput.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    throw new Error('Format alamat email Google tidak valid.');
  }

  const label = clampString(labelInput, 120);
  const path = 'directoryAccess';

  // Prevent duplicates
  const existing = await getDocs(
    query(collection(db, path), where('email', '==', email), limit(1))
  );
  if (!existing.empty) {
    throw new Error('Email tersebut sudah terdaftar dalam daftar izin.');
  }

  try {
    await addDoc(collection(db, path), {
      email,
      label,
      addedByUid: user.uid,
      addedByName: clampString(user.displayName || user.email || 'Admin', 120),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function removeDirectoryAccess(accessId: string): Promise<void> {
  const path = `directoryAccess/${accessId}`;
  try {
    await deleteDoc(doc(db, 'directoryAccess', accessId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function checkUserDirectoryAccess(
  emailInput: string | null | undefined
): Promise<boolean> {
  const email = (emailInput ?? '').trim().toLowerCase();
  if (!email) return false;
  if (email === ADMIN_EMAIL.toLowerCase()) return true;

  try {
    const snap = await getDocs(
      query(collection(db, 'directoryAccess'), where('email', '==', email), limit(1))
    );
    return !snap.empty;
  } catch {
    return false;
  }
}

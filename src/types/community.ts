export type NavSection =
  | 'overview'
  | 'upa'
  | 'pembimbing'
  | 'programs'
  | 'reports'
  | 'matrix'
  | 'directory'
  | 'pelopor'
  | 'regional'
  | 'admin';

export interface Member {
  rowIndex: number;
  no: string;
  id: string;
  nia: string;
  namaLengkap: string;
  noHp: string;
  email: string;
  jk: string; // 'L' | 'P' | ''
  tempatLahir: string;
  pernikahan: string;
  tglLahir: string;
  tglLahirDate: Date | null;
  usia: number | null;
  golDarah: string;
  pendidikan: string;
  lembagaPendidikan: string;
  amanahStruktur: string;
  hasAmanahAktif: boolean;
  asuransiKesehatan: string;
  penghasilan: string;
  pekerjaan: string;
  kodeAlamatPembinaan: string;
  provinsiPembinaan: string;
  kabKotaPembinaan: string;
  kecamatanPembinaan: string;
  kelurahanPembinaan: string;
  kodeUpa: string;
  namaPembimbing: string;
  pjUpa: string;
  jenjang: string;
  usiaJenjang: number | null;
  aktivasi: string; // 'Sudah' | 'Belum' | other
  kodeAlamatTinggal: string;
  provinsiTinggal: string;
  kabKotaTinggal: string;
  kecamatanTinggal: string;
  kelurahanTinggal: string;
  kodeAlamatKtp: string;
  provinsiKtp: string;
  kabKotaKtp: string;
  kecamatanKtp: string;
  kelurahanKtp: string;
  alamatLengkapTinggal?: string;
  rtTinggal?: string;
  rwTinggal?: string;
  hasLocalUpdate?: boolean;
  localUpdateCatatan?: string;
  localUpdatedAt?: Date | null;
  localUpdatedByName?: string;
  profileCompleteness: number; // 0-100 across tracked profile fields
  missingFields: string[];
  raw: Record<string, string>;
}

export interface SheetTabInfo {
  sheetId: number;
  title: string;
  rowCount: number;
  columnCount: number;
  detectedType: 'members' | 'programs' | 'reports' | 'other';
  headers: string[];
  dataRowCount: number;
}

export interface GenericSheetRow {
  rowIndex: number;
  data: Record<string, string>;
}

export interface LoadedSpreadsheetData {
  spreadsheetId: string;
  title: string;
  lastSyncedAt: Date;
  tabs: SheetTabInfo[];
  memberTabTitle: string;
  members: Member[];
  programTabTitle: string | null;
  programRows: GenericSheetRow[];
  programHeaders: string[];
  reportTabTitle: string | null;
  reportRows: GenericSheetRow[];
  reportHeaders: string[];
}

export interface MatrixDrawerState {
  title: string;
  subtitle: string;
  members: Member[];
}

export interface LocalProgramNote {
  id: string;
  done: boolean;
  note: string;
  targetDate: string;
  pic: string;
}

export interface ProgramSegment {
  id: string;
  code: string;
  title: string;
  category: 'Aktivasi' | 'Pembinaan' | 'Kepemimpinan' | 'Kesejahteraan' | 'Pendataan';
  description: string;
  recommendation: string;
  members: Member[];
  priority: 'Tinggi' | 'Sedang' | 'Terjadwal';
  shareOfTotal: number;
}

export type ProgramCategory =
  | 'Aktivasi'
  | 'Pembinaan'
  | 'Kepemimpinan'
  | 'Kesejahteraan'
  | 'Pendataan'
  | 'Sosial';

export type ProgramPriority = 'Tinggi' | 'Sedang' | 'Terjadwal';
export type ProgramStatus = 'Rencana' | 'Berjalan' | 'Selesai' | 'Ditunda';

export interface CommunityProgramDoc {
  id: string;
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
  ownerId: string;
  ownerName: string;
  attendanceCount?: number;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface ProgramAttendanceDoc {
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
  checkedInAt: Date | null;
  checkedInBy: string;
}

export type ActivityReportCategory =
  | 'Kajian & Pembinaan'
  | 'Rapat Koordinasi'
  | 'Sosial & Bakti'
  | 'Pelatihan'
  | 'Silaturahmi'
  | 'Lainnya';

export type ActivityReportStatus = 'Draft' | 'Terkirim' | 'Selesai';

export interface ActivityReportDoc {
  id: string;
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
  ownerId: string;
  ownerName: string;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface UpaSummaryRow {
  kodeUpa: string;
  namaPembimbing: string;
  pjUpa: string;
  kecamatan: string;
  kelurahan: string;
  total: number;
  perempuan: number;
  lakiLaki: number;
  sudah: number;
  belum: number;
  aktivasiRate: number;
  avgCompleteness: number;
  avgUsia: number | null;
  jenjangBreakdown: Record<string, number>;
  dominantJenjang: string;
  members: Member[];
}

export interface MemberUpdateDoc {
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
  createdAt: Date | null;
  updatedAt: Date | null;
}

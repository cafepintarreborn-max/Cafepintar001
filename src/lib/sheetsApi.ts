import type {
  GenericSheetRow,
  LoadedSpreadsheetData,
  Member,
  SheetTabInfo,
} from '../types/community';

export const DEFAULT_SPREADSHEET_ID =
  '1vDqox6nVHkyqm32jUtjNRKbpgOn1Mrbi3QvhfBsoB5w';

export const DEFAULT_SPREADSHEET_URL = `https://docs.google.com/spreadsheets/d/${DEFAULT_SPREADSHEET_ID}/edit?usp=sharing`;

export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match?.[1]) return match[1];
  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) return trimmed;
  return null;
}

export class SheetsApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'SheetsApiError';
    this.status = status;
  }
}

function normalizeHeader(h: string): string {
  return h
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function parseFlexibleDate(value: string): Date | null {
  const s = value.trim();
  if (!s) return null;

  // Format: YYYY-MM-DD or YYYY/MM/DD
  const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso) {
    const d = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    if (!Number.isNaN(d.getTime())) return d;
  }

  // Format: DD/MM/YYYY or DD-MM-YYYY
  const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    const d = new Date(year, month - 1, day);
    if (
      !Number.isNaN(d.getTime()) &&
      d.getMonth() === month - 1 &&
      d.getDate() === day
    ) {
      return d;
    }
  }

  // Format: "12 Januari 1985" or "12 Jan 1985"
  const monthMap: Record<string, number> = {
    jan: 0,
    januari: 0,
    january: 0,
    feb: 1,
    februari: 1,
    february: 1,
    mar: 2,
    maret: 2,
    march: 2,
    apr: 3,
    april: 3,
    mei: 4,
    may: 4,
    jun: 5,
    juni: 5,
    june: 5,
    jul: 6,
    juli: 6,
    july: 6,
    agu: 7,
    agustus: 7,
    aug: 7,
    august: 7,
    sep: 8,
    september: 8,
    okt: 9,
    oktober: 9,
    oct: 9,
    october: 9,
    nov: 10,
    november: 10,
    des: 11,
    desember: 11,
    dec: 11,
    december: 11,
  };
  const textMatch = s.toLowerCase().match(/(\d{1,2})\s+([a-z]+)\s+(\d{4})/);
  if (textMatch && monthMap[textMatch[2]] !== undefined) {
    const d = new Date(
      Number(textMatch[3]),
      monthMap[textMatch[2]],
      Number(textMatch[1])
    );
    if (!Number.isNaN(d.getTime())) return d;
  }

  // Fallback native parse
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime()) && parsed.getFullYear() > 1900) {
    return parsed;
  }
  return null;
}

function parseNumber(val: string): number | null {
  const s = val.replace(/,/g, '.').trim();
  if (!s) return null;
  const num = Number(s);
  return Number.isFinite(num) ? num : null;
}

function isValidPhone(val: string): boolean {
  const digits = val.replace(/\D/g, '');
  return digits.length >= 8;
}

function cleanValue(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val).trim();
}

function detectTabType(
  title: string,
  headers: string[]
): SheetTabInfo['detectedType'] {
  const t = title.toLowerCase();
  const joined = headers.map(normalizeHeader).join(' | ');

  if (
    joined.includes('nama lengkap') ||
    joined.includes('nia') ||
    joined.includes('kode upa') ||
    joined.includes('kecamatan pembinaan') ||
    joined.includes('jenjang')
  ) {
    return 'members';
  }

  if (
    t.includes('program') ||
    t.includes('agenda') ||
    t.includes('rencana') ||
    t.includes('proker') ||
    joined.includes('nama program') ||
    joined.includes('target peserta')
  ) {
    return 'programs';
  }

  if (
    t.includes('report') ||
    t.includes('laporan') ||
    t.includes('kegiatan') ||
    t.includes('aktivitas') ||
    t.includes('aktifitas') ||
    t.includes('presensi') ||
    t.includes('evaluasi')
  ) {
    return 'reports';
  }

  return 'other';
}

function createColumnAccessor(headers: string[]) {
  const indexMap = new Map<string, number>();
  headers.forEach((h, idx) => {
    const key = normalizeHeader(h);
    if (key && !indexMap.has(key)) {
      indexMap.set(key, idx);
    }
  });

  return (row: string[], candidates: string[]): string => {
    for (const c of candidates) {
      const idx = indexMap.get(normalizeHeader(c));
      if (idx !== undefined) {
        return cleanValue(row[idx]);
      }
    }
    return '';
  };
}

function parseMemberRows(headers: string[], rows: string[][]): Member[] {
  const get = createColumnAccessor(headers);
  const members: Member[] = [];

  rows.forEach((row, i) => {
    if (!row || row.every((cell) => !cleanValue(cell))) return;

    const raw: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (h) raw[h] = cleanValue(row[idx]);
    });

    const namaLengkap = get(row, ['Nama Lengkap', 'Nama', 'Member']);
    const id = get(row, ['ID', 'Kode Anggota']);
    const nia = get(row, ['NIA', 'Nomor Induk', 'No Anggota']);

    // Skip empty trailing rows that have neither name nor ID/NIA
    if (!namaLengkap && !id && !nia) return;

    const noHp = get(row, ['No HP', 'No. HP', 'HP', 'WhatsApp', 'Telepon']);
    const email = get(row, ['Email', 'Surel']);
    const jkRaw = get(row, ['JK', 'Jenis Kelamin', 'Gender']).toUpperCase();
    const jk = jkRaw.startsWith('L')
      ? 'L'
      : jkRaw.startsWith('P')
      ? 'P'
      : jkRaw;

    const tglLahir = get(row, ['Tgl Lahir', 'Tanggal Lahir', 'DOB']);
    const tglLahirDate = parseFlexibleDate(tglLahir);
    let usia = parseNumber(get(row, ['Usia', 'Umur']));
    if (usia === null && tglLahirDate) {
      const now = new Date();
      let computed = now.getFullYear() - tglLahirDate.getFullYear();
      const mDiff = now.getMonth() - tglLahirDate.getMonth();
      if (mDiff < 0 || (mDiff === 0 && now.getDate() < tglLahirDate.getDate())) {
        computed--;
      }
      if (computed >= 0 && computed <= 120) usia = computed;
    }

    const pendidikan = get(row, ['Pendidikan', 'Pendidikan Terakhir']);
    const lembagaPendidikan = get(row, [
      'Lembaga Pendidikan',
      'Instansi Pendidikan',
      'Kampus',
    ]);
    const amanahStruktur = get(row, ['Amanah Struktur', 'Amanah', 'Jabatan']);
    const amanahNorm = amanahStruktur.toUpperCase().trim();
    const hasAmanahAktif = Boolean(
      amanahNorm &&
        !amanahNorm.startsWith('TIDAK ADA') &&
        amanahNorm !== '-' &&
        amanahNorm !== 'NIHIL'
    );

    const asuransiKesehatan = get(row, ['Asuransi Kesehatan', 'Asuransi', 'BPJS']);
    const penghasilan = get(row, ['Penghasilan', 'Pendapatan']);
    const pekerjaan = get(row, ['Pekerjaan', 'Profesi']);
    const golDarah = get(row, ['Gol Darah', 'Golongan Darah']);
    const kodeUpa = get(row, ['Kode UPA', 'Unit', 'Kode Kelompok']);
    const namaPembimbing = get(row, [
      'Pembimbing',
      'Pembimbing/Pembina',
      'Nama Pembimbing/Pembina',
      'Nama Pembimbing',
      'Pembina',
      'Mentor',
    ]);
    const pjUpa = get(row, ['PJ UPA', 'Penanggung Jawab']);
    const jenjang = get(row, ['Jenjang', 'Level', 'Kategori']).toUpperCase();
    const usiaJenjang = parseNumber(get(row, ['Usia Jenjang', 'Lama Jenjang']));
    const aktivasi = get(row, ['Aktivasi', 'Status Aktivasi', 'Status']);

    // Track completeness across 8 key community profile attributes
    const missingFields: string[] = [];
    if (!isValidPhone(noHp)) missingFields.push('No HP Valid');
    if (!email) missingFields.push('Email');
    if (!golDarah) missingFields.push('Gol Darah');
    if (!pendidikan) missingFields.push('Pendidikan');
    if (!pekerjaan) missingFields.push('Pekerjaan');
    if (!penghasilan) missingFields.push('Penghasilan');
    if (!asuransiKesehatan) missingFields.push('Asuransi Kesehatan');
    if (!kodeUpa || !namaPembimbing) missingFields.push('Pembinaan & UPA');

    const totalTracked = 8;
    const filledCount = totalTracked - missingFields.length;
    const profileCompleteness = Math.round((filledCount / totalTracked) * 100);

    members.push({
      rowIndex: i + 2,
      no: get(row, ['No.', 'No']) || String(i + 1),
      id: id || `ROW-${i + 2}`,
      nia,
      namaLengkap: namaLengkap || '(Tanpa Nama)',
      noHp,
      email,
      jk,
      tempatLahir: get(row, ['Tempat Lahir']),
      pernikahan: get(row, ['Pernikahan', 'Status Pernikahan']),
      tglLahir,
      tglLahirDate,
      usia,
      golDarah,
      pendidikan,
      lembagaPendidikan,
      amanahStruktur,
      hasAmanahAktif,
      asuransiKesehatan,
      penghasilan,
      pekerjaan,
      kodeAlamatPembinaan: get(row, ['Kode Alamat Pembinaan']),
      provinsiPembinaan: get(row, ['Provinsi Pembinaan']),
      kabKotaPembinaan: get(row, ['Kab / Kota Pembinaan', 'Kab/Kota Pembinaan']),
      kecamatanPembinaan: get(row, ['Kecamatan Pembinaan', 'Kecamatan']),
      kelurahanPembinaan: get(row, ['Kelurahan Pembinaan', 'Kelurahan']),
      kodeUpa,
      namaPembimbing,
      pjUpa,
      jenjang: jenjang || 'BELUM DITETAPKAN',
      usiaJenjang,
      aktivasi: aktivasi || 'Belum',
      kodeAlamatTinggal: get(row, ['Kode Alamat Tinggal']),
      alamatLengkapTinggal: get(row, [
        'Alamat Lengkap Tinggal',
        'Alamat Tinggal',
        'Alamat Lengkap',
        'Alamat Domisili',
      ]),
      rtTinggal: get(row, ['RT Tinggal', 'RT']),
      rwTinggal: get(row, ['RW Tinggal', 'RW']),
      provinsiTinggal: get(row, ['Provinsi Tinggal']),
      kabKotaTinggal: get(row, ['Kab / Kota Tinggal', 'Kab/Kota Tinggal']),
      kecamatanTinggal: get(row, ['Kecamatan Tinggal']),
      kelurahanTinggal: get(row, ['Kelurahan Tinggal']),
      kodeAlamatKtp: get(row, ['Kode Alamat KTP']),
      provinsiKtp: get(row, ['Provinsi KTP']),
      kabKotaKtp: get(row, ['Kab / Kota KTP', 'Kab/Kota KTP']),
      kecamatanKtp: get(row, ['Kecamatan KTP']),
      kelurahanKtp: get(row, ['Kelurahan KTP']),
      profileCompleteness,
      missingFields,
      raw,
    });
  });

  return members;
}

function parseGenericRows(
  headers: string[],
  rows: string[][]
): GenericSheetRow[] {
  const result: GenericSheetRow[] = [];
  rows.forEach((row, idx) => {
    if (!row || row.every((c) => !cleanValue(c))) return;
    const data: Record<string, string> = {};
    headers.forEach((h, colIdx) => {
      if (h) data[h] = cleanValue(row[colIdx]);
    });
    result.push({ rowIndex: idx + 2, data });
  });
  return result;
}

export async function fetchSpreadsheetDashboardData(
  accessToken: string,
  spreadsheetId: string = DEFAULT_SPREADSHEET_ID
): Promise<LoadedSpreadsheetData> {
  const metaUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}?fields=properties.title,sheets.properties(sheetId,title,gridProperties)`;

  const metaRes = await fetch(metaUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (metaRes.status === 401) {
    throw new SheetsApiError(
      'Sesi akses Google Sheets telah berakhir. Silakan masuk kembali.',
      401
    );
  }
  if (metaRes.status === 403) {
    throw new SheetsApiError(
      'Akun Google ini tidak memiliki izin membaca spreadsheet tersebut. Pastikan file telah dibagikan ke akun Anda.',
      403
    );
  }
  if (metaRes.status === 404) {
    throw new SheetsApiError(
      'Spreadsheet tidak ditemukan. Periksa kembali tautan atau ID Google Sheets.',
      404
    );
  }
  if (!metaRes.ok) {
    throw new SheetsApiError(
      `Gagal membaca metadata Google Sheets (kode ${metaRes.status}).`,
      metaRes.status
    );
  }

  const metaJson = (await metaRes.json()) as {
    properties?: { title?: string };
    sheets?: Array<{
      properties: {
        sheetId: number;
        title: string;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }>;
  };

  const sheetList = metaJson.sheets ?? [];
  if (sheetList.length === 0) {
    throw new SheetsApiError('Spreadsheet tidak memiliki tab data.', 400);
  }

  // Batch fetch all tabs cleanly using actual metadata titles
  const rangesParam = sheetList
    .map((s) => `ranges=${encodeURIComponent(`'${s.properties.title.replace(/'/g, "''")}'`)}`)
    .join('&');

  const batchUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}/values:batchGet?${rangesParam}&valueRenderOption=FORMATTED_VALUE`;

  const valuesRes = await fetch(batchUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (valuesRes.status === 401) {
    throw new SheetsApiError(
      'Sesi akses Google Sheets telah berakhir. Silakan masuk kembali.',
      401
    );
  }
  if (!valuesRes.ok) {
    throw new SheetsApiError(
      `Gagal mengambil isi tab spreadsheet (kode ${valuesRes.status}).`,
      valuesRes.status
    );
  }

  const valuesJson = (await valuesRes.json()) as {
    valueRanges?: Array<{ range?: string; values?: string[][] }>;
  };

  const valueRanges = valuesJson.valueRanges ?? [];
  const tabs: SheetTabInfo[] = [];

  let memberTabTitle = sheetList[0].properties.title;
  let members: Member[] = [];
  let memberTabScore = -1;

  let programTabTitle: string | null = null;
  let programHeaders: string[] = [];
  let programRows: GenericSheetRow[] = [];

  let reportTabTitle: string | null = null;
  let reportHeaders: string[] = [];
  let reportRows: GenericSheetRow[] = [];

  sheetList.forEach((s, idx) => {
    const rawValues = valueRanges[idx]?.values ?? [];
    const headers = (rawValues[0] ?? []).map((h) => cleanValue(h));
    const bodyRows = rawValues.slice(1);
    const detectedType = detectTabType(s.properties.title, headers);

    tabs.push({
      sheetId: s.properties.sheetId,
      title: s.properties.title,
      rowCount: s.properties.gridProperties?.rowCount ?? rawValues.length,
      columnCount:
        s.properties.gridProperties?.columnCount ?? headers.length,
      detectedType,
      headers: headers.filter(Boolean),
      dataRowCount: bodyRows.filter((r) => r.some((c) => cleanValue(c))).length,
    });

    if (detectedType === 'members' || (idx === 0 && memberTabScore < 0)) {
      const parsed = parseMemberRows(headers, bodyRows);
      const score = detectedType === 'members' ? 100 + parsed.length : parsed.length;
      if (score > memberTabScore) {
        memberTabScore = score;
        memberTabTitle = s.properties.title;
        members = parsed;
      }
    } else if (detectedType === 'programs' && !programTabTitle) {
      programTabTitle = s.properties.title;
      programHeaders = headers.filter(Boolean);
      programRows = parseGenericRows(headers, bodyRows);
    } else if (detectedType === 'reports' && !reportTabTitle) {
      reportTabTitle = s.properties.title;
      reportHeaders = headers.filter(Boolean);
      reportRows = parseGenericRows(headers, bodyRows);
    }
  });

  return {
    spreadsheetId,
    title: metaJson.properties?.title || 'Spreadsheet Komunitas Cafepintar',
    lastSyncedAt: new Date(),
    tabs,
    memberTabTitle,
    members,
    programTabTitle,
    programRows,
    programHeaders,
    reportTabTitle,
    reportRows,
    reportHeaders,
  };
}

export function parseRawTabsToDashboardData(
  spreadsheetId: string,
  title: string,
  rawTabs: Array<{ title: string; values: string[][] }>
): LoadedSpreadsheetData {
  const tabs: SheetTabInfo[] = [];

  let memberTabTitle = rawTabs[0]?.title || 'Data Anggota';
  let members: Member[] = [];
  let memberTabScore = -1;

  let programTabTitle: string | null = null;
  let programHeaders: string[] = [];
  let programRows: GenericSheetRow[] = [];

  let reportTabTitle: string | null = null;
  let reportHeaders: string[] = [];
  let reportRows: GenericSheetRow[] = [];

  rawTabs.forEach((tab, idx) => {
    const rawValues = tab.values ?? [];
    const headers = (rawValues[0] ?? []).map((h) => cleanValue(h));
    const bodyRows = rawValues.slice(1);
    const detectedType = detectTabType(tab.title, headers);

    tabs.push({
      sheetId: idx,
      title: tab.title,
      rowCount: rawValues.length,
      columnCount: headers.length,
      detectedType,
      headers: headers.filter(Boolean),
      dataRowCount: bodyRows.filter((r) => r.some((c) => cleanValue(c))).length,
    });

    if (detectedType === 'members' || (idx === 0 && memberTabScore < 0)) {
      const parsed = parseMemberRows(headers, bodyRows);
      const score = detectedType === 'members' ? 100 + parsed.length : parsed.length;
      if (score > memberTabScore) {
        memberTabScore = score;
        memberTabTitle = tab.title;
        members = parsed;
      }
    } else if (detectedType === 'programs' && !programTabTitle) {
      programTabTitle = tab.title;
      programHeaders = headers.filter(Boolean);
      programRows = parseGenericRows(headers, bodyRows);
    } else if (detectedType === 'reports' && !reportTabTitle) {
      reportTabTitle = tab.title;
      reportHeaders = headers.filter(Boolean);
      reportRows = parseGenericRows(headers, bodyRows);
    }
  });

  return {
    spreadsheetId,
    title: title || 'Spreadsheet Komunitas Cafepintar',
    lastSyncedAt: new Date(),
    tabs,
    memberTabTitle,
    members,
    programTabTitle,
    programRows,
    programHeaders,
    reportTabTitle,
    reportRows,
    reportHeaders,
  };
}

// ---- Direct Google Sheets Read/Write Helpers for Member Updates ----

export interface MemberSheetUpdatePayload {
  memberKey: string;
  nia?: string;
  namaLengkap?: string;
  alamatLengkapTinggal?: string;
  rtTinggal?: string;
  rwTinggal?: string;
  kodeAlamatTinggal?: string;
  kelurahanTinggal?: string;
  kecamatanTinggal?: string;
  kabKotaTinggal?: string;
  provinsiTinggal?: string;
  kelurahanKtp?: string;
  kecamatanKtp?: string;
  kabKotaKtp?: string;
  provinsiKtp?: string;
  pekerjaan?: string;
  penghasilan?: string;
  pendidikan?: string;
  asuransiKesehatan?: string;
  noHp?: string;
  email?: string;
}

export interface MemberSheetRowSnapshot {
  spreadsheetTitle: string;
  tabTitle: string;
  rowNumber: number; // 1-based sheet row number
  values: MemberSheetUpdatePayload;
}

export interface SheetUpdateResult {
  tabTitle: string;
  rowNumber: number;
  updatedFields: string[];
  addedColumns: string[];
}

export interface BatchSheetSyncResult {
  tabTitle: string;
  updatedCount: number;
  notFound: string[];
  addedColumns: string[];
}

function columnIndexToA1(index: number): string {
  let col = index + 1;
  let result = '';
  while (col > 0) {
    const rem = (col - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    col = Math.floor((col - 1) / 26);
  }
  return result;
}

function quoteSheetTitle(title: string): string {
  return `'${title.replace(/'/g, "''")}'`;
}

interface FieldSpec {
  key: Exclude<keyof MemberSheetUpdatePayload, 'memberKey'>;
  label: string;
  headerCandidates: string[];
  defaultHeader: string;
  autoCreateIfMissing: boolean;
}

const SHEET_FIELD_SPECS: FieldSpec[] = [
  {
    key: 'alamatLengkapTinggal',
    label: 'Alamat Lengkap Tinggal',
    headerCandidates: [
      'Alamat Lengkap Tinggal',
      'Alamat Tinggal',
      'Alamat Lengkap',
      'Alamat Domisili',
    ],
    defaultHeader: 'Alamat Lengkap Tinggal',
    autoCreateIfMissing: true,
  },
  {
    key: 'rtTinggal',
    label: 'RT Tinggal',
    headerCandidates: ['RT Tinggal', 'RT'],
    defaultHeader: 'RT Tinggal',
    autoCreateIfMissing: true,
  },
  {
    key: 'rwTinggal',
    label: 'RW Tinggal',
    headerCandidates: ['RW Tinggal', 'RW'],
    defaultHeader: 'RW Tinggal',
    autoCreateIfMissing: true,
  },
  {
    key: 'kodeAlamatTinggal',
    label: 'Kode Alamat Tinggal',
    headerCandidates: ['Kode Alamat Tinggal'],
    defaultHeader: 'Kode Alamat Tinggal',
    autoCreateIfMissing: false,
  },
  {
    key: 'kelurahanTinggal',
    label: 'Kelurahan Tinggal',
    headerCandidates: ['Kelurahan Tinggal'],
    defaultHeader: 'Kelurahan Tinggal',
    autoCreateIfMissing: false,
  },
  {
    key: 'kecamatanTinggal',
    label: 'Kecamatan Tinggal',
    headerCandidates: ['Kecamatan Tinggal'],
    defaultHeader: 'Kecamatan Tinggal',
    autoCreateIfMissing: false,
  },
  {
    key: 'kabKotaTinggal',
    label: 'Kab / Kota Tinggal',
    headerCandidates: ['Kab / Kota Tinggal', 'Kab/Kota Tinggal'],
    defaultHeader: 'Kab / Kota Tinggal',
    autoCreateIfMissing: false,
  },
  {
    key: 'provinsiTinggal',
    label: 'Provinsi Tinggal',
    headerCandidates: ['Provinsi Tinggal'],
    defaultHeader: 'Provinsi Tinggal',
    autoCreateIfMissing: false,
  },
  {
    key: 'kelurahanKtp',
    label: 'Kelurahan KTP',
    headerCandidates: ['Kelurahan KTP'],
    defaultHeader: 'Kelurahan KTP',
    autoCreateIfMissing: false,
  },
  {
    key: 'kecamatanKtp',
    label: 'Kecamatan KTP',
    headerCandidates: ['Kecamatan KTP'],
    defaultHeader: 'Kecamatan KTP',
    autoCreateIfMissing: false,
  },
  {
    key: 'kabKotaKtp',
    label: 'Kab / Kota KTP',
    headerCandidates: ['Kab / Kota KTP', 'Kab/Kota KTP'],
    defaultHeader: 'Kab / Kota KTP',
    autoCreateIfMissing: false,
  },
  {
    key: 'provinsiKtp',
    label: 'Provinsi KTP',
    headerCandidates: ['Provinsi KTP'],
    defaultHeader: 'Provinsi KTP',
    autoCreateIfMissing: false,
  },
  {
    key: 'pekerjaan',
    label: 'Pekerjaan',
    headerCandidates: ['Pekerjaan', 'Profesi'],
    defaultHeader: 'Pekerjaan',
    autoCreateIfMissing: false,
  },
  {
    key: 'penghasilan',
    label: 'Penghasilan',
    headerCandidates: ['Penghasilan', 'Pendapatan'],
    defaultHeader: 'Penghasilan',
    autoCreateIfMissing: false,
  },
  {
    key: 'pendidikan',
    label: 'Pendidikan',
    headerCandidates: ['Pendidikan', 'Pendidikan Terakhir'],
    defaultHeader: 'Pendidikan',
    autoCreateIfMissing: false,
  },
  {
    key: 'asuransiKesehatan',
    label: 'Asuransi Kesehatan',
    headerCandidates: ['Asuransi Kesehatan', 'Asuransi', 'BPJS'],
    defaultHeader: 'Asuransi Kesehatan',
    autoCreateIfMissing: false,
  },
  {
    key: 'noHp',
    label: 'No HP',
    headerCandidates: ['No HP', 'No. HP', 'HP', 'WhatsApp', 'Telepon'],
    defaultHeader: 'No HP',
    autoCreateIfMissing: false,
  },
  {
    key: 'email',
    label: 'Email',
    headerCandidates: ['Email', 'Surel'],
    defaultHeader: 'Email',
    autoCreateIfMissing: false,
  },
];

function sanitizeIdForMatch(raw: string): string {
  return raw.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

interface MemberSheetContext {
  spreadsheetTitle: string;
  sheetId: number;
  tabTitle: string;
  columnCount: number;
  headers: string[];
  rows: string[][];
}

async function loadMemberSheetContext(
  accessToken: string,
  spreadsheetId: string,
  preferredTabTitle?: string
): Promise<MemberSheetContext> {
  const metaUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}?fields=properties.title,sheets.properties(sheetId,title,gridProperties)`;

  const metaRes = await fetch(metaUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (metaRes.status === 401) {
    throw new SheetsApiError(
      'Sesi akses Google Sheets berakhir. Silakan masuk ulang dengan akun Google Anda.',
      401
    );
  }
  if (metaRes.status === 403) {
    throw new SheetsApiError(
      'Akun Google ini belum memiliki izin Editor pada spreadsheet tersebut.',
      403
    );
  }
  if (metaRes.status === 404) {
    throw new SheetsApiError(
      'Spreadsheet tidak ditemukan. Periksa kembali tautan spreadsheet.',
      404
    );
  }
  if (!metaRes.ok) {
    throw new SheetsApiError(
      `Gagal membaca metadata Google Sheets (kode ${metaRes.status}).`,
      metaRes.status
    );
  }

  const metaJson = (await metaRes.json()) as {
    properties?: { title?: string };
    sheets?: Array<{
      properties: {
        sheetId: number;
        title: string;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }>;
  };

  const sheetList = metaJson.sheets ?? [];
  if (sheetList.length === 0) {
    throw new SheetsApiError('Spreadsheet tidak memiliki tab data.', 400);
  }

  const rangesParam = sheetList
    .map((s) => `ranges=${encodeURIComponent(quoteSheetTitle(s.properties.title))}`)
    .join('&');

  const valuesRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchGet?${rangesParam}&valueRenderOption=FORMATTED_VALUE`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );

  if (valuesRes.status === 401) {
    throw new SheetsApiError(
      'Sesi akses Google Sheets berakhir. Silakan masuk ulang.',
      401
    );
  }
  if (valuesRes.status === 403) {
    throw new SheetsApiError(
      'Akun Google ini tidak memiliki akses ke spreadsheet tersebut.',
      403
    );
  }
  if (!valuesRes.ok) {
    throw new SheetsApiError(
      `Gagal membaca baris Google Sheets (kode ${valuesRes.status}).`,
      valuesRes.status
    );
  }

  const valuesJson = (await valuesRes.json()) as {
    valueRanges?: Array<{ values?: string[][] }>;
  };

  const valueRanges = valuesJson.valueRanges ?? [];
  let chosenIdx = 0;

  if (preferredTabTitle) {
    const exact = sheetList.findIndex(
      (s) => s.properties.title === preferredTabTitle
    );
    if (exact >= 0) chosenIdx = exact;
  } else {
    let bestScore = -1;
    sheetList.forEach((s, idx) => {
      const rawVals = valueRanges[idx]?.values ?? [];
      const headers = (rawVals[0] ?? []).map(cleanValue);
      const detected = detectTabType(s.properties.title, headers);
      const rowLen = Math.max(0, rawVals.length - 1);
      const score = detected === 'members' ? 100000 + rowLen : idx === 0 ? rowLen : -1;
      if (score > bestScore) {
        bestScore = score;
        chosenIdx = idx;
      }
    });
  }

  const chosen = sheetList[chosenIdx];
  const rawValues = valueRanges[chosenIdx]?.values ?? [];
  const headers = (rawValues[0] ?? []).map(cleanValue);
  const rows = rawValues.slice(1);

  return {
    spreadsheetTitle: metaJson.properties?.title || 'Google Sheets Cafepintar',
    sheetId: chosen.properties.sheetId,
    tabTitle: chosen.properties.title,
    columnCount: chosen.properties.gridProperties?.columnCount ?? Math.max(headers.length, 26),
    headers,
    rows,
  };
}

function buildHeaderIndexMap(headers: string[]): Map<string, number> {
  const map = new Map<string, number>();
  headers.forEach((h, idx) => {
    const key = normalizeHeader(h);
    if (key && !map.has(key)) map.set(key, idx);
  });
  return map;
}

function findColumnIndex(
  headerMap: Map<string, number>,
  candidates: string[]
): number {
  for (const c of candidates) {
    const idx = headerMap.get(normalizeHeader(c));
    if (idx !== undefined) return idx;
  }
  return -1;
}

function findMemberRowNumber(
  headers: string[],
  rows: string[][],
  memberKey: string,
  nia?: string
): number | null {
  const headerMap = buildHeaderIndexMap(headers);
  const idCol = findColumnIndex(headerMap, ['ID', 'Kode Anggota']);
  const niaCol = findColumnIndex(headerMap, ['NIA', 'Nomor Induk', 'No Anggota']);

  const cleanKey = memberKey.trim();
  const sanitizedKey = sanitizeIdForMatch(cleanKey);

  // 1. Exact ID match (including sanitized match for IDs containing punctuation)
  if (idCol >= 0 && cleanKey && !/^ROW[_-]\d+$/i.test(cleanKey)) {
    for (let i = 0; i < rows.length; i++) {
      const cell = cleanValue(rows[i]?.[idCol]);
      if (!cell) continue;
      if (cell === cleanKey || sanitizeIdForMatch(cell) === sanitizedKey) {
        return i + 2;
      }
    }
  }

  // 2. Fallback ROW-<number> key
  const rowMatch = cleanKey.match(/^ROW[_-](\d+)$/i);
  if (rowMatch) {
    const num = Number(rowMatch[1]);
    if (num >= 2 && num <= rows.length + 1) {
      return num;
    }
  }

  // 3. Fallback NIA match
  const cleanNia = (nia ?? '').trim();
  if (niaCol >= 0 && cleanNia) {
    for (let i = 0; i < rows.length; i++) {
      if (cleanValue(rows[i]?.[niaCol]) === cleanNia) {
        return i + 2;
      }
    }
  }

  return null;
}

export async function fetchMemberRowForUpdate(
  accessToken: string,
  spreadsheetId: string,
  memberKey: string,
  fallbackNia?: string,
  preferredTabTitle?: string
): Promise<MemberSheetRowSnapshot | null> {
  const ctx = await loadMemberSheetContext(
    accessToken,
    spreadsheetId,
    preferredTabTitle
  );
  const rowNumber = findMemberRowNumber(
    ctx.headers,
    ctx.rows,
    memberKey,
    fallbackNia
  );
  if (!rowNumber) return null;

  const row = ctx.rows[rowNumber - 2] ?? [];
  const get = createColumnAccessor(ctx.headers);

  return {
    spreadsheetTitle: ctx.spreadsheetTitle,
    tabTitle: ctx.tabTitle,
    rowNumber,
    values: {
      memberKey,
      nia: get(row, ['NIA', 'Nomor Induk', 'No Anggota']),
      namaLengkap: get(row, ['Nama Lengkap', 'Nama', 'Member']),
      alamatLengkapTinggal: get(row, [
        'Alamat Lengkap Tinggal',
        'Alamat Tinggal',
        'Alamat Lengkap',
        'Alamat Domisili',
      ]),
      rtTinggal: get(row, ['RT Tinggal', 'RT']),
      rwTinggal: get(row, ['RW Tinggal', 'RW']),
      kodeAlamatTinggal: get(row, ['Kode Alamat Tinggal']),
      kelurahanTinggal: get(row, ['Kelurahan Tinggal']),
      kecamatanTinggal: get(row, ['Kecamatan Tinggal']),
      kabKotaTinggal: get(row, ['Kab / Kota Tinggal', 'Kab/Kota Tinggal']),
      provinsiTinggal: get(row, ['Provinsi Tinggal']),
      kelurahanKtp: get(row, ['Kelurahan KTP']),
      kecamatanKtp: get(row, ['Kecamatan KTP']),
      kabKotaKtp: get(row, ['Kab / Kota KTP', 'Kab/Kota KTP']),
      provinsiKtp: get(row, ['Provinsi KTP']),
      pekerjaan: get(row, ['Pekerjaan', 'Profesi']),
      penghasilan: get(row, ['Penghasilan', 'Pendapatan']),
      pendidikan: get(row, ['Pendidikan', 'Pendidikan Terakhir']),
      asuransiKesehatan: get(row, ['Asuransi Kesehatan', 'Asuransi', 'BPJS']),
      noHp: get(row, ['No HP', 'No. HP', 'HP', 'WhatsApp', 'Telepon']),
      email: get(row, ['Email', 'Surel']),
    },
  };
}

async function ensureColumnsExist(
  accessToken: string,
  spreadsheetId: string,
  ctx: MemberSheetContext,
  neededFields: Set<string>
): Promise<{
  headerMap: Map<string, number>;
  addedColumns: string[];
  headerUpdates: Array<{ range: string; values: string[][] }>;
}> {
  const headerMap = buildHeaderIndexMap(ctx.headers);
  let nextColIndex = ctx.headers.length;
  const addedColumns: string[] = [];
  const headerUpdates: Array<{ range: string; values: string[][] }> = [];

  for (const spec of SHEET_FIELD_SPECS) {
    if (!neededFields.has(spec.key)) continue;
    const existing = findColumnIndex(headerMap, spec.headerCandidates);
    if (existing < 0 && spec.autoCreateIfMissing) {
      headerMap.set(normalizeHeader(spec.defaultHeader), nextColIndex);
      addedColumns.push(spec.defaultHeader);
      headerUpdates.push({
        range: `${quoteSheetTitle(ctx.tabTitle)}!${columnIndexToA1(nextColIndex)}1`,
        values: [[spec.defaultHeader]],
      });
      nextColIndex++;
    }
  }

  if (nextColIndex > ctx.columnCount) {
    const addCount = nextColIndex - ctx.columnCount;
    const expandRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        spreadsheetId
      )}:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          requests: [
            {
              appendDimension: {
                sheetId: ctx.sheetId,
                dimension: 'COLUMNS',
                length: addCount,
              },
            },
          ],
        }),
      }
    );
    if (expandRes.status === 401) {
      throw new SheetsApiError('Sesi akses Google Sheets berakhir.', 401);
    }
    if (expandRes.status === 403) {
      throw new SheetsApiError(
        'Akun Google Anda tidak memiliki izin Editor untuk menambah kolom pada Google Sheets.',
        403
      );
    }
    if (!expandRes.ok) {
      throw new SheetsApiError(
        `Gagal menambah kolom baru di Google Sheets (kode ${expandRes.status}).`,
        expandRes.status
      );
    }
  }

  return { headerMap, addedColumns, headerUpdates };
}

export async function updateMemberRowInSheet(
  accessToken: string,
  spreadsheetId: string,
  payload: MemberSheetUpdatePayload,
  options?: { tabTitle?: string; expectedRowNumber?: number }
): Promise<SheetUpdateResult> {
  const ctx = await loadMemberSheetContext(
    accessToken,
    spreadsheetId,
    options?.tabTitle
  );

  const rowNumber =
    findMemberRowNumber(ctx.headers, ctx.rows, payload.memberKey, payload.nia) ??
    (options?.expectedRowNumber &&
    options.expectedRowNumber >= 2 &&
    options.expectedRowNumber <= ctx.rows.length + 1
      ? options.expectedRowNumber
      : null);

  if (!rowNumber) {
    throw new SheetsApiError(
      'Baris data anggota tidak ditemukan di Google Sheets. Pastikan ID atau NIA sesuai dengan spreadsheet.',
      404
    );
  }

  const neededFields = new Set<string>();
  for (const spec of SHEET_FIELD_SPECS) {
    const val = payload[spec.key];
    if (val !== undefined && val !== '') {
      neededFields.add(spec.key);
    }
  }

  const { headerMap, addedColumns, headerUpdates } = await ensureColumnsExist(
    accessToken,
    spreadsheetId,
    ctx,
    neededFields
  );

  const dataUpdates: Array<{ range: string; values: string[][] }> = [
    ...headerUpdates,
  ];
  const updatedFields: string[] = [];

  for (const spec of SHEET_FIELD_SPECS) {
    const rawVal = payload[spec.key];
    if (rawVal === undefined) continue;
    const colIdx = findColumnIndex(headerMap, spec.headerCandidates);
    if (colIdx < 0) continue;

    // Avoid overwriting existing sheet value with empty string if field wasn't provided
    // unless caller explicitly passed a trimmed non-empty value or field already exists
    const currentCell = cleanValue(ctx.rows[rowNumber - 2]?.[colIdx]);
    const nextVal = rawVal.trim();
    if (nextVal === currentCell) continue;

    dataUpdates.push({
      range: `${quoteSheetTitle(ctx.tabTitle)}!${columnIndexToA1(colIdx)}${rowNumber}`,
      values: [[nextVal]],
    });
    updatedFields.push(spec.label);
  }

  if (dataUpdates.length === 0) {
    return {
      tabTitle: ctx.tabTitle,
      rowNumber,
      updatedFields: [],
      addedColumns: [],
    };
  }

  const writeRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: dataUpdates,
      }),
    }
  );

  if (writeRes.status === 401) {
    throw new SheetsApiError(
      'Sesi akses Google Sheets berakhir. Silakan masuk ulang.',
      401
    );
  }
  if (writeRes.status === 403) {
    throw new SheetsApiError(
      'Akun Google ini tidak memiliki izin Editor untuk mengubah isi Google Sheets.',
      403
    );
  }
  if (!writeRes.ok) {
    throw new SheetsApiError(
      `Gagal menyimpan perubahan ke Google Sheets (kode ${writeRes.status}).`,
      writeRes.status
    );
  }

  return {
    tabTitle: ctx.tabTitle,
    rowNumber,
    updatedFields,
    addedColumns,
  };
}

export async function batchUpdateMembersInSheet(
  accessToken: string,
  spreadsheetId: string,
  payloads: MemberSheetUpdatePayload[],
  preferredTabTitle?: string
): Promise<BatchSheetSyncResult> {
  if (payloads.length === 0) {
    return {
      tabTitle: preferredTabTitle || '',
      updatedCount: 0,
      notFound: [],
      addedColumns: [],
    };
  }

  const ctx = await loadMemberSheetContext(
    accessToken,
    spreadsheetId,
    preferredTabTitle
  );

  const neededFields = new Set<string>();
  for (const p of payloads) {
    for (const spec of SHEET_FIELD_SPECS) {
      if (p[spec.key] && p[spec.key]!.trim()) {
        neededFields.add(spec.key);
      }
    }
  }

  const { headerMap, addedColumns, headerUpdates } = await ensureColumnsExist(
    accessToken,
    spreadsheetId,
    ctx,
    neededFields
  );

  const dataUpdates: Array<{ range: string; values: string[][] }> = [
    ...headerUpdates,
  ];
  const notFound: string[] = [];
  let updatedCount = 0;

  for (const payload of payloads) {
    const rowNumber = findMemberRowNumber(
      ctx.headers,
      ctx.rows,
      payload.memberKey,
      payload.nia
    );
    if (!rowNumber) {
      notFound.push(payload.namaLengkap || payload.memberKey);
      continue;
    }

    let memberChanged = false;
    for (const spec of SHEET_FIELD_SPECS) {
      const val = payload[spec.key];
      if (val === undefined) continue;
      const colIdx = findColumnIndex(headerMap, spec.headerCandidates);
      if (colIdx < 0) continue;
      const nextVal = val.trim();
      const currentCell = cleanValue(ctx.rows[rowNumber - 2]?.[colIdx]);
      if (!nextVal || nextVal === currentCell) continue;

      dataUpdates.push({
        range: `${quoteSheetTitle(ctx.tabTitle)}!${columnIndexToA1(colIdx)}${rowNumber}`,
        values: [[nextVal]],
      });
      memberChanged = true;
    }

    if (memberChanged) updatedCount++;
  }

  if (dataUpdates.length > 0) {
    const writeRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        spreadsheetId
      )}/values:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          valueInputOption: 'RAW',
          data: dataUpdates,
        }),
      }
    );

    if (writeRes.status === 401) {
      throw new SheetsApiError(
        'Sesi akses Google Sheets berakhir. Silakan masuk ulang.',
        401
      );
    }
    if (writeRes.status === 403) {
      throw new SheetsApiError(
        'Akun Google ini tidak memiliki izin Editor untuk mengubah isi Google Sheets.',
        403
      );
    }
    if (!writeRes.ok) {
      throw new SheetsApiError(
        `Gagal menyinkronkan data ke Google Sheets (kode ${writeRes.status}).`,
        writeRes.status
      );
    }
  }

  return {
    tabTitle: ctx.tabTitle,
    updatedCount,
    notFound,
    addedColumns,
  };
}

import type { Member, ProgramSegment, UpaSummaryRow } from '../types/community';

export const JENJANG_ORDER = [
  'PRATAMA',
  'MUDA',
  'MADYA',
  'DEWASA',
  'UTAMA',
  'BELUM DITETAPKAN',
];

export const AGE_BRACKETS = [
  '< 25 thn',
  '25–34 thn',
  '35–44 thn',
  '45–54 thn',
  '55+ thn',
  'Tidak terisi',
];

export const INDONESIAN_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export function isActivated(member: Member): boolean {
  const s = member.aktivasi.trim().toLowerCase();
  return s === 'sudah' || s === 'aktif' || s === 'ya' || s === 'verified';
}

export function getAgeBracket(usia: number | null): string {
  if (usia === null || Number.isNaN(usia)) return 'Tidak terisi';
  if (usia < 25) return '< 25 thn';
  if (usia <= 34) return '25–34 thn';
  if (usia <= 44) return '35–44 thn';
  if (usia <= 54) return '45–54 thn';
  return '55+ thn';
}

export function titleCase(str: string): string {
  if (!str) return '-';
  return str
    .toLowerCase()
    .split(/\s+/)
    .map((w) => {
      if (['dki', 'ktp', 'upa', 'pj', 'bpjs', 'kis', 's1', 's2', 's3', 'd3', 'd4', 'sma', 'smk', 'ma'].includes(w)) {
        return w.toUpperCase();
      }
      return w.charAt(0).toUpperCase() + w.slice(1);
    })
    .join(' ');
}

export function maskPhone(phone: string, mask: boolean): string {
  if (!phone) return '-';
  if (!mask) return phone;
  const trimmed = phone.trim();
  if (trimmed.length <= 5) return '•••••';
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-2)}`;
}

export function maskEmail(email: string, mask: boolean): string {
  if (!email) return '-';
  if (!mask) return email;
  const parts = email.split('@');
  if (parts.length !== 2) return '••••••';
  return `${parts[0].slice(0, 2)}••••@${parts[1]}`;
}

export interface CountItem {
  label: string;
  count: number;
  percentage: number;
}

export function computeDistribution(
  members: Member[],
  selector: (m: Member) => string,
  order?: string[]
): CountItem[] {
  const counts = new Map<string, number>();
  for (const m of members) {
    const key = selector(m).trim() || 'Tidak terisi';
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const total = members.length || 1;
  const items: CountItem[] = Array.from(counts.entries()).map(
    ([label, count]) => ({
      label,
      count,
      percentage: Math.round((count / total) * 1000) / 10,
    })
  );

  if (order) {
    items.sort((a, b) => {
      const ia = order.indexOf(a.label);
      const ib = order.indexOf(b.label);
      const posA = ia === -1 ? 999 : ia;
      const posB = ib === -1 ? 999 : ib;
      if (posA !== posB) return posA - posB;
      return b.count - a.count;
    });
  } else {
    items.sort((a, b) => b.count - a.count);
  }
  return items;
}

export interface CommunityOverviewStats {
  total: number;
  aktivasiSudah: number;
  aktivasiBelum: number;
  aktivasiRate: number;
  lakiLaki: number;
  perempuan: number;
  uniqueKecamatan: number;
  uniqueKelurahan: number;
  uniqueUpa: number;
  uniquePembina: number;
  amanahAktif: number;
  avgAge: number | null;
  avgCompleteness: number;
  seniorCount: number; // DEWASA + UTAMA
  birthdaysThisMonth: number;
}

export function computeOverviewStats(members: Member[]): CommunityOverviewStats {
  const total = members.length;
  let aktivasiSudah = 0;
  let lakiLaki = 0;
  let perempuan = 0;
  let amanahAktif = 0;
  let seniorCount = 0;
  let ageSum = 0;
  let ageCount = 0;
  let compSum = 0;
  let birthdaysThisMonth = 0;

  const kecSet = new Set<string>();
  const kelSet = new Set<string>();
  const upaSet = new Set<string>();
  const pembinaSet = new Set<string>();
  const currentMonth = new Date().getMonth();

  for (const m of members) {
    if (isActivated(m)) aktivasiSudah++;
    if (m.jk === 'L') lakiLaki++;
    if (m.jk === 'P') perempuan++;
    if (m.hasAmanahAktif) amanahAktif++;
    if (m.jenjang === 'DEWASA' || m.jenjang === 'UTAMA') seniorCount++;
    if (m.usia !== null && m.usia > 0 && m.usia < 120) {
      ageSum += m.usia;
      ageCount++;
    }
    compSum += m.profileCompleteness;
    if (m.kecamatanPembinaan) kecSet.add(m.kecamatanPembinaan);
    if (m.kelurahanPembinaan) kelSet.add(m.kelurahanPembinaan);
    if (m.kodeUpa) upaSet.add(m.kodeUpa);
    if (m.namaPembimbing) pembinaSet.add(m.namaPembimbing);
    if (m.tglLahirDate && m.tglLahirDate.getMonth() === currentMonth) {
      birthdaysThisMonth++;
    }
  }

  return {
    total,
    aktivasiSudah,
    aktivasiBelum: total - aktivasiSudah,
    aktivasiRate: total > 0 ? Math.round((aktivasiSudah / total) * 1000) / 10 : 0,
    lakiLaki,
    perempuan,
    uniqueKecamatan: kecSet.size,
    uniqueKelurahan: kelSet.size,
    uniqueUpa: upaSet.size,
    uniquePembina: pembinaSet.size,
    amanahAktif,
    avgAge: ageCount > 0 ? Math.round((ageSum / ageCount) * 10) / 10 : null,
    avgCompleteness: total > 0 ? Math.round(compSum / total) : 0,
    seniorCount,
    birthdaysThisMonth,
  };
}

export interface GroupReportRow {
  key: string;
  total: number;
  lakiLaki: number;
  perempuan: number;
  sudah: number;
  belum: number;
  aktivasiRate: number;
  amanahAktif: number;
  upaCount: number;
  avgCompleteness: number;
  avgUsiaJenjang: number | null;
  members: Member[];
}

export function buildGroupReport(
  members: Member[],
  keyFn: (m: Member) => string,
  sortOrder?: string[]
): GroupReportRow[] {
  const buckets = new Map<string, Member[]>();
  for (const m of members) {
    const k = keyFn(m).trim() || 'Tidak terisi';
    const arr = buckets.get(k);
    if (arr) arr.push(m);
    else buckets.set(k, [m]);
  }

  const rows: GroupReportRow[] = Array.from(buckets.entries()).map(
    ([key, list]) => {
      let l = 0;
      let p = 0;
      let sudah = 0;
      let amanah = 0;
      let compSum = 0;
      let ujSum = 0;
      let ujCount = 0;
      const upaSet = new Set<string>();

      for (const m of list) {
        if (m.jk === 'L') l++;
        if (m.jk === 'P') p++;
        if (isActivated(m)) sudah++;
        if (m.hasAmanahAktif) amanah++;
        if (m.kodeUpa) upaSet.add(m.kodeUpa);
        compSum += m.profileCompleteness;
        if (m.usiaJenjang !== null && Number.isFinite(m.usiaJenjang)) {
          ujSum += m.usiaJenjang;
          ujCount++;
        }
      }

      const total = list.length;
      return {
        key,
        total,
        lakiLaki: l,
        perempuan: p,
        sudah,
        belum: total - sudah,
        aktivasiRate: total > 0 ? Math.round((sudah / total) * 1000) / 10 : 0,
        amanahAktif: amanah,
        upaCount: upaSet.size,
        avgCompleteness: total > 0 ? Math.round(compSum / total) : 0,
        avgUsiaJenjang:
          ujCount > 0 ? Math.round((ujSum / ujCount) * 10) / 10 : null,
        members: list,
      };
    }
  );

  if (sortOrder) {
    rows.sort((a, b) => {
      const ia = sortOrder.indexOf(a.key);
      const ib = sortOrder.indexOf(b.key);
      const posA = ia === -1 ? 999 : ia;
      const posB = ib === -1 ? 999 : ib;
      if (posA !== posB) return posA - posB;
      return b.total - a.total;
    });
  } else {
    rows.sort((a, b) => b.total - a.total);
  }
  return rows;
}

export interface DataQualityField {
  field: string;
  filled: number;
  missing: number;
  total: number;
  rate: number;
  missingMembers: Member[];
}

export function computeDataQuality(members: Member[]): DataQualityField[] {
  const total = members.length;
  const defs: Array<{ field: string; check: (m: Member) => boolean }> = [
    {
      field: 'No HP Valid (min. 8 digit)',
      check: (m) => m.noHp.replace(/\D/g, '').length >= 8,
    },
    { field: 'Email', check: (m) => Boolean(m.email) },
    { field: 'Kode UPA', check: (m) => Boolean(m.kodeUpa) },
    { field: 'Nama Pembimbing / Pembina', check: (m) => Boolean(m.namaPembimbing) },
    { field: 'Pendidikan', check: (m) => Boolean(m.pendidikan) },
    { field: 'Pekerjaan', check: (m) => Boolean(m.pekerjaan) },
    { field: 'Penghasilan', check: (m) => Boolean(m.penghasilan) },
    { field: 'Asuransi Kesehatan', check: (m) => Boolean(m.asuransiKesehatan) },
    { field: 'Golongan Darah', check: (m) => Boolean(m.golDarah) },
    { field: 'Tanggal Lahir', check: (m) => Boolean(m.tglLahirDate) },
  ];

  return defs.map((d) => {
    const missingMembers: Member[] = [];
    let filled = 0;
    for (const m of members) {
      if (d.check(m)) filled++;
      else missingMembers.push(m);
    }
    return {
      field: d.field,
      filled,
      missing: total - filled,
      total,
      rate: total > 0 ? Math.round((filled / total) * 1000) / 10 : 0,
      missingMembers,
    };
  });
}

export interface MatrixResult {
  rowLabels: string[];
  colLabels: string[];
  cells: Record<string, Record<string, Member[]>>;
  rowTotals: Record<string, number>;
  colTotals: Record<string, number>;
  grandTotal: number;
  maxCell: number;
}

export function buildMatrix(
  members: Member[],
  rowFn: (m: Member) => string,
  colFn: (m: Member) => string,
  options?: {
    rowOrder?: string[];
    colOrder?: string[];
    maxRows?: number;
    maxCols?: number;
  }
): MatrixResult {
  const rowCounts = new Map<string, number>();
  const colCounts = new Map<string, number>();
  const rawCells: Record<string, Record<string, Member[]>> = {};

  for (const m of members) {
    const r = rowFn(m).trim() || 'Tidak terisi';
    const c = colFn(m).trim() || 'Tidak terisi';
    rowCounts.set(r, (rowCounts.get(r) ?? 0) + 1);
    colCounts.set(c, (colCounts.get(c) ?? 0) + 1);
    if (!rawCells[r]) rawCells[r] = {};
    if (!rawCells[r][c]) rawCells[r][c] = [];
    rawCells[r][c].push(m);
  }

  let rowLabels = Array.from(rowCounts.keys());
  let colLabels = Array.from(colCounts.keys());

  if (options?.rowOrder) {
    rowLabels.sort((a, b) => {
      const ia = options.rowOrder!.indexOf(a);
      const ib = options.rowOrder!.indexOf(b);
      const pa = ia === -1 ? 999 : ia;
      const pb = ib === -1 ? 999 : ib;
      if (pa !== pb) return pa - pb;
      return (rowCounts.get(b) ?? 0) - (rowCounts.get(a) ?? 0);
    });
  } else {
    rowLabels.sort((a, b) => (rowCounts.get(b) ?? 0) - (rowCounts.get(a) ?? 0));
  }

  if (options?.colOrder) {
    colLabels.sort((a, b) => {
      const ia = options.colOrder!.indexOf(a);
      const ib = options.colOrder!.indexOf(b);
      const pa = ia === -1 ? 999 : ia;
      const pb = ib === -1 ? 999 : ib;
      if (pa !== pb) return pa - pb;
      return (colCounts.get(b) ?? 0) - (colCounts.get(a) ?? 0);
    });
  } else {
    colLabels.sort((a, b) => (colCounts.get(b) ?? 0) - (colCounts.get(a) ?? 0));
  }

  if (options?.maxRows) rowLabels = rowLabels.slice(0, options.maxRows);
  if (options?.maxCols) colLabels = colLabels.slice(0, options.maxCols);

  const cells: Record<string, Record<string, Member[]>> = {};
  const rowTotals: Record<string, number> = {};
  const colTotals: Record<string, number> = {};
  let maxCell = 0;
  let grandTotal = 0;

  for (const r of rowLabels) {
    cells[r] = {};
    rowTotals[r] = 0;
    for (const c of colLabels) {
      const list = rawCells[r]?.[c] ?? [];
      cells[r][c] = list;
      rowTotals[r] += list.length;
      colTotals[c] = (colTotals[c] ?? 0) + list.length;
      grandTotal += list.length;
      if (list.length > maxCell) maxCell = list.length;
    }
  }

  return {
    rowLabels,
    colLabels,
    cells,
    rowTotals,
    colTotals,
    grandTotal,
    maxCell,
  };
}

export function getBirthdaysInMonth(members: Member[], monthIdx: number): Member[] {
  return members
    .filter((m) => m.tglLahirDate && m.tglLahirDate.getMonth() === monthIdx)
    .sort((a, b) => (a.tglLahirDate?.getDate() ?? 0) - (b.tglLahirDate?.getDate() ?? 0));
}

export function buildProgramSegments(members: Member[]): ProgramSegment[] {
  const total = members.length || 1;
  const belumAktivasi = members.filter((m) => !isActivated(m));
  const mudaPratama = members.filter(
    (m) => m.jenjang === 'MUDA' || m.jenjang === 'PRATAMA'
  );
  const madya = members.filter((m) => m.jenjang === 'MADYA');
  const dewasaUtama = members.filter(
    (m) => m.jenjang === 'DEWASA' || m.jenjang === 'UTAMA'
  );
  const tanpaAsuransi = members.filter((m) => {
    const a = m.asuransiKesehatan.trim().toUpperCase();
    return a === 'TIDAK PUNYA' || a === 'TIDAK ADA';
  });
  const tanpaPembina = members.filter(
    (m) => !m.namaPembimbing.trim() || !m.kodeUpa.trim()
  );
  const dataBelumLengkap = members.filter((m) => m.profileCompleteness < 65);
  const berpenghasilanRendah = members.filter((m) => {
    const p = m.penghasilan.toLowerCase();
    return (
      p.includes('kurang dari rp. 500') || p.includes('500.000 - rp. 1.999')
    );
  });

  return [
    {
      id: 'prog-aktivasi',
      code: '01',
      title: 'Akselerasi Aktivasi Anggota',
      category: 'Aktivasi',
      description:
        'Pendampingan terfokus untuk anggota dengan status aktivasi Belum agar terverifikasi dan terhubung ke unit pembinaan aktif.',
      recommendation:
        'Lakukan gelombang verifikasi berkala per Kecamatan melalui koordinasi PJ UPA dan pengingat langsung via daftar segmen.',
      members: belumAktivasi,
      priority: 'Tinggi',
      shareOfTotal: Math.round((belumAktivasi.length / total) * 1000) / 10,
    },
    {
      id: 'prog-pendataan',
      code: '02',
      title: 'Pemutakhiran Profil & Kontak Anggota',
      category: 'Pendataan',
      description:
        'Melengkapi data pendidikan, pekerjaan, penghasilan, asuransi kesehatan, golongan darah, dan email pada anggota dengan kelengkapan di bawah 65%.',
      recommendation:
        'Kirim formulir pemutakhiran data melalui pembimbing masing-masing unit dengan target penuntasan per triwulan.',
      members: dataBelumLengkap,
      priority: 'Tinggi',
      shareOfTotal: Math.round((dataBelumLengkap.length / total) * 1000) / 10,
    },
    {
      id: 'prog-upa',
      code: '03',
      title: 'Penempatan UPA & Pembimbing',
      category: 'Pembinaan',
      description:
        'Menghubungkan anggota yang belum memiliki Kode UPA atau Nama Pembimbing/Pembina ke kelompok binaan terdekat berdasarkan wilayah.',
      recommendation:
        'Petakan domisili kelurahan pembinaan untuk menyeimbangkan beban jumlah binaan pada setiap Pembina.',
      members: tanpaPembina,
      priority: 'Tinggi',
      shareOfTotal: Math.round((tanpaPembina.length / total) * 1000) / 10,
    },
    {
      id: 'prog-muda-pratama',
      code: '04',
      title: 'Kelas Dasar & Penguatan Komunitas',
      category: 'Pembinaan',
      description:
        'Program rutin peningkatan kapasitas, literasi organisasi, dan pengenalan ekosistem Cafepintar bagi jenjang Pratama dan Muda.',
      recommendation:
        'Selenggarakan pertemuan tematik bulanan berbasis kecamatan besar seperti wilayah dengan kepadatan anggota tertinggi.',
      members: mudaPratama,
      priority: 'Sedang',
      shareOfTotal: Math.round((mudaPratama.length / total) * 1000) / 10,
    },
    {
      id: 'prog-madya',
      code: '05',
      title: 'Pengembangan Kompetensi Jenjang Madya',
      category: 'Pembinaan',
      description:
        'Pelatihan fasilitator, manajemen kegiatan komunitas, dan persiapan kaderisasi menuju jenjang kepemimpinan berikutnya.',
      recommendation:
        'Libatkan anggota Madya yang telah aktif sebagai koordinator acara komunitas dan mentor pendamping unit.',
      members: madya,
      priority: 'Sedang',
      shareOfTotal: Math.round((madya.length / total) * 1000) / 10,
    },
    {
      id: 'prog-kepemimpinan',
      code: '06',
      title: 'Forum Kepemimpinan & Kaderisasi Senior',
      category: 'Kepemimpinan',
      description:
        'Konsolidasi strategis anggota jenjang Dewasa dan Utama sebagai motor penggerak, pembina unit, dan pengampu amanah struktur.',
      recommendation:
        'Adakan evaluasi kuartalan efektivitas pembinaan lintas kecamatan serta mentoring bagi calon PJ UPA baru.',
      members: dewasaUtama,
      priority: 'Terjadwal',
      shareOfTotal: Math.round((dewasaUtama.length / total) * 1000) / 10,
    },
    {
      id: 'prog-kesehatan',
      code: '07',
      title: 'Edukasi & Fasilitasi Jaminan Kesehatan',
      category: 'Kesejahteraan',
      description:
        'Pendampingan informasi kepesertaan BPJS/KIS bagi anggota yang tercatat belum memiliki asuransi kesehatan.',
      recommendation:
        'Sediakan klinik informasi pendaftaran jaminan kesehatan mandiri maupun bantuan daerah saat agenda komunitas.',
      members: tanpaAsuransi,
      priority: 'Sedang',
      shareOfTotal: Math.round((tanpaAsuransi.length / total) * 1000) / 10,
    },
    {
      id: 'prog-ekonomi',
      code: '08',
      title: 'Pemberdayaan Ekonomi & Kewirausahaan',
      category: 'Kesejahteraan',
      description:
        'Program pelatihan usaha mikro, jejaring bisnis komunitas, dan peningkatan penghasilan bagi anggota pada segmen pendapatan awal.',
      recommendation:
        'Hubungkan dengan mentor usaha di internal komunitas yang berasal dari latar belakang wiraswasta atau profesional.',
      members: berpenghasilanRendah,
      priority: 'Terjadwal',
      shareOfTotal:
        Math.round((berpenghasilanRendah.length / total) * 1000) / 10,
    },
  ];
}

function escapeCsvCell(value: unknown): string {
  const s = String(value ?? '');
  // Neutralize spreadsheet formula injection
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number>>
): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportMembersCsv(
  members: Member[],
  filename: string = 'anggota-cafepintar.csv'
): void {
  const headers = [
    'No',
    'NIA',
    'Nama Lengkap',
    'JK',
    'Usia',
    'Jenjang',
    'Usia Jenjang',
    'Aktivasi',
    'Kode Alamat Pembinaan',
    'Provinsi Pembinaan',
    'Kab / Kota Pembinaan',
    'Kecamatan Pembinaan',
    'Kelurahan Pembinaan',
    'Alamat Lengkap Tinggal',
    'RT Tinggal',
    'RW Tinggal',
    'Kode Alamat Tinggal',
    'Provinsi Tinggal',
    'Kab / Kota Tinggal',
    'Kecamatan Tinggal',
    'Kelurahan Tinggal',
    'Kode Alamat KTP',
    'Provinsi KTP',
    'Kab / Kota KTP',
    'Kecamatan KTP',
    'Kelurahan KTP',
    'Kode UPA',
    'Nama Pembimbing/Pembina',
    'PJ UPA',
    'Amanah Struktur',
    'Pendidikan',
    'Pekerjaan',
    'Penghasilan',
    'Asuransi Kesehatan',
    'No HP',
    'Email',
    'Kelengkapan (%)',
    'Diperbarui di Dashboard',
  ];
  const rows = members.map((m) => [
    m.no,
    m.nia,
    m.namaLengkap,
    m.jk,
    m.usia ?? '',
    m.jenjang,
    m.usiaJenjang ?? '',
    m.aktivasi,
    m.kodeAlamatPembinaan,
    m.provinsiPembinaan,
    m.kabKotaPembinaan,
    m.kecamatanPembinaan,
    m.kelurahanPembinaan,
    m.alamatLengkapTinggal ?? '',
    m.rtTinggal ?? '',
    m.rwTinggal ?? '',
    m.kodeAlamatTinggal,
    m.provinsiTinggal,
    m.kabKotaTinggal,
    m.kecamatanTinggal,
    m.kelurahanTinggal,
    m.kodeAlamatKtp,
    m.provinsiKtp,
    m.kabKotaKtp,
    m.kecamatanKtp,
    m.kelurahanKtp,
    m.kodeUpa,
    m.namaPembimbing,
    m.pjUpa,
    m.amanahStruktur,
    m.pendidikan,
    m.pekerjaan,
    m.penghasilan,
    m.asuransiKesehatan,
    m.noHp,
    m.email,
    m.profileCompleteness,
    m.hasLocalUpdate ? 'Ya' : 'Tidak',
  ]);
  downloadCsv(filename, headers, rows);
}

export function buildUpaSummaries(members: Member[]): UpaSummaryRow[] {
  const buckets = new Map<string, Member[]>();
  for (const m of members) {
    const code = m.kodeUpa.trim();
    if (!code) continue;
    const list = buckets.get(code);
    if (list) list.push(m);
    else buckets.set(code, [m]);
  }

  const mostFrequent = (map: Map<string, number>): string => {
    let best = '';
    let max = 0;
    for (const [k, v] of map.entries()) {
      if (v > max) {
        max = v;
        best = k;
      }
    }
    return best;
  };

  const rows: UpaSummaryRow[] = [];
  for (const [kodeUpa, list] of buckets.entries()) {
    let p = 0;
    let l = 0;
    let sudah = 0;
    let compSum = 0;
    let ageSum = 0;
    let ageCount = 0;
    const pembinaFreq = new Map<string, number>();
    const pjFreq = new Map<string, number>();
    const kecFreq = new Map<string, number>();
    const kelFreq = new Map<string, number>();
    const jenjangFreq = new Map<string, number>();

    for (const m of list) {
      if (m.jk === 'P') p++;
      if (m.jk === 'L') l++;
      if (isActivated(m)) sudah++;
      compSum += m.profileCompleteness;
      if (m.usia !== null && m.usia > 0 && m.usia < 120) {
        ageSum += m.usia;
        ageCount++;
      }
      if (m.namaPembimbing.trim()) {
        pembinaFreq.set(
          m.namaPembimbing.trim(),
          (pembinaFreq.get(m.namaPembimbing.trim()) ?? 0) + 1
        );
      }
      if (m.pjUpa.trim()) {
        pjFreq.set(m.pjUpa.trim(), (pjFreq.get(m.pjUpa.trim()) ?? 0) + 1);
      }
      if (m.kecamatanPembinaan.trim()) {
        kecFreq.set(
          m.kecamatanPembinaan.trim(),
          (kecFreq.get(m.kecamatanPembinaan.trim()) ?? 0) + 1
        );
      }
      if (m.kelurahanPembinaan.trim()) {
        kelFreq.set(
          m.kelurahanPembinaan.trim(),
          (kelFreq.get(m.kelurahanPembinaan.trim()) ?? 0) + 1
        );
      }
      const j = m.jenjang.trim() || 'BELUM DITETAPKAN';
      jenjangFreq.set(j, (jenjangFreq.get(j) ?? 0) + 1);
    }

    const total = list.length;
    const jenjangBreakdown: Record<string, number> = {};
    for (const [k, v] of jenjangFreq.entries()) {
      jenjangBreakdown[k] = v;
    }

    rows.push({
      kodeUpa,
      namaPembimbing: mostFrequent(pembinaFreq),
      pjUpa: mostFrequent(pjFreq),
      kecamatan: mostFrequent(kecFreq),
      kelurahan: mostFrequent(kelFreq),
      total,
      perempuan: p,
      lakiLaki: l,
      sudah,
      belum: total - sudah,
      aktivasiRate: total > 0 ? Math.round((sudah / total) * 1000) / 10 : 0,
      avgCompleteness: total > 0 ? Math.round(compSum / total) : 0,
      avgUsia: ageCount > 0 ? Math.round((ageSum / ageCount) * 10) / 10 : null,
      jenjangBreakdown,
      dominantJenjang: mostFrequent(jenjangFreq),
      members: list,
    });
  }

  rows.sort((a, b) => b.total - a.total || a.kodeUpa.localeCompare(b.kodeUpa));
  return rows;
}


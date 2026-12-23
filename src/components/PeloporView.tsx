import { useEffect, useMemo, useState } from 'react';
import {
  Search,
  RotateCcw,
  QrCode,
  Download,
  Copy,
  Check,
  X,
  Table2,
  LayoutGrid,
  Printer,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
} from 'lucide-react';
import type { Member } from '../types/community';
import {
  isActivated,
  maskEmail,
  maskPhone,
  titleCase,
} from '../lib/analytics';
import { exportDataset } from '../lib/exports';
import {
  buildPeloporQrText,
  downloadMemberQrPng,
  exportPeloporQrPdf,
  generateQrDataUrl,
  type QrContentMode,
} from '../lib/qrHelper';
import { ExportButtons } from './ExportButtons';
import { SortHeaderButton } from './SortHeaderButton';

interface PeloporViewProps {
  members: Member[];
  privacyMask: boolean;
  onSelectMember: (member: Member) => void;
  spreadsheetId?: string;
}

const PELOPOR_JENJANGS = ['UTAMA', 'DEWASA', 'MADYA'] as const;
type PeloporJenjang = (typeof PELOPOR_JENJANGS)[number];
type ViewMode = 'table' | 'qr';
type TableDensity = 'full' | 'compact';
type UpdateFilter = 'ALL' | 'UPDATED' | 'NOT_UPDATED' | 'MISSING_FULL_ADDRESS';
type SortKey = 'nama' | 'jenjang' | 'kecamatan' | 'pembina' | 'completeness' | 'aktivasi' | 'updated';

function norm(s: string | undefined): string {
  return (s ?? '').trim().toUpperCase();
}

function formatDateId(d: Date | null | undefined): string {
  if (!d) return '-';
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getJenjangBadgeClass(jenjang: string): string {
  const j = norm(jenjang);
  if (j === 'UTAMA') {
    return 'bg-[#0F4C45] text-white';
  }
  if (j === 'DEWASA') {
    return 'bg-blue-700 text-white';
  }
  return 'bg-amber-700 text-white';
}

function formatAlamatRingkas(
  kel: string,
  kec: string,
  kab: string,
  prov: string,
  detail?: string,
  rt?: string,
  rw?: string
): string {
  const rtRw = [rt ? `RT ${rt}` : '', rw ? `RW ${rw}` : '']
    .filter(Boolean)
    .join('/');
  const parts = [
    detail?.trim() || '',
    rtRw,
    kel ? titleCase(kel) : '',
    kec ? titleCase(kec) : '',
    kab ? titleCase(kab) : '',
    prov ? titleCase(prov) : '',
  ].filter(Boolean);
  return parts.join(', ');
}

function getFullExportPayload(members: Member[]) {
  const headers = [
    'NIA',
    'Nama Lengkap',
    'Jenjang',
    'Usia Jenjang',
    'JK',
    'No HP',
    'Email',
    'Tempat Lahir',
    'Tanggal Lahir',
    'Usia',
    'Status Pernikahan',
    'Gol Darah',
    'Pendidikan',
    'Lembaga Pendidikan',
    'Pekerjaan',
    'Penghasilan',
    'Asuransi Kesehatan',
    'Amanah Struktur',
    'Kode UPA',
    'Nama Pembimbing',
    'PJ UPA',
    'Aktivasi',
    'Alamat Lengkap Tinggal (Update)',
    'RT Tinggal',
    'RW Tinggal',
    'Kelurahan Tinggal',
    'Kecamatan Tinggal',
    'Kab/Kota Tinggal',
    'Provinsi Tinggal',
    'Kode Alamat Tinggal',
    'Kelurahan Pembinaan',
    'Kecamatan Pembinaan',
    'Kab/Kota Pembinaan',
    'Kelurahan KTP',
    'Kecamatan KTP',
    'Kab/Kota KTP',
    'Kelengkapan (%)',
    'Kolom Kurang',
    'Status Update',
    'Waktu Update',
    'Diperbarui Oleh',
    'Catatan Update',
  ];

  const rows = members.map((m) => [
    m.nia || '',
    m.namaLengkap || '',
    titleCase(m.jenjang),
    m.usiaJenjang ?? '',
    m.jk || '',
    m.noHp || '',
    m.email || '',
    m.tempatLahir || '',
    m.tglLahir || '',
    m.usia ?? '',
    m.pernikahan || '',
    m.golDarah || '',
    m.pendidikan || '',
    m.lembagaPendidikan || '',
    m.pekerjaan || '',
    m.penghasilan || '',
    m.asuransiKesehatan || '',
    m.amanahStruktur || '',
    m.kodeUpa || '',
    m.namaPembimbing || '',
    m.pjUpa || '',
    isActivated(m) ? 'Sudah' : 'Belum',
    m.alamatLengkapTinggal || '',
    m.rtTinggal || '',
    m.rwTinggal || '',
    m.kelurahanTinggal || '',
    m.kecamatanTinggal || '',
    m.kabKotaTinggal || '',
    m.provinsiTinggal || '',
    m.kodeAlamatTinggal || '',
    m.kelurahanPembinaan || '',
    m.kecamatanPembinaan || '',
    m.kabKotaPembinaan || '',
    m.kelurahanKtp || '',
    m.kecamatanKtp || '',
    m.kabKotaKtp || '',
    m.profileCompleteness,
    m.missingFields.join('; '),
    m.hasLocalUpdate ? 'Sudah Diperbarui' : 'Data Asli',
    formatDateId(m.localUpdatedAt),
    m.localUpdatedByName || '',
    m.localUpdateCatatan || '',
  ]);

  return { headers, rows };
}

function QrCardTile({
  member,
  mode,
  spreadsheetId,
  onPreview,
}: {
  member: Member;
  mode: QrContentMode;
  spreadsheetId?: string;
  onPreview: (m: Member) => void;
}) {
  const [qrUrl, setQrUrl] = useState<string>('');

  const payload = useMemo(
    () => buildPeloporQrText(member, mode, spreadsheetId),
    [member, mode, spreadsheetId]
  );

  useEffect(() => {
    let cancelled = false;
    void generateQrDataUrl(payload, 240).then((url) => {
      if (!cancelled) setQrUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [payload]);

  const loc = [
    member.kelurahanTinggal ? titleCase(member.kelurahanTinggal) : '',
    member.kecamatanTinggal ? titleCase(member.kecamatanTinggal) : '',
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <article className="bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden flex flex-col break-inside-avoid">
      <div
        className={`px-3 py-1.5 text-[11px] font-bold tracking-wide text-center uppercase ${getJenjangBadgeClass(
          member.jenjang
        )}`}
      >
        Pelopor · {member.jenjang || '-'}
      </div>
      <div className="p-4 flex-1 flex flex-col items-center text-center">
        <button
          type="button"
          onClick={() => onPreview(member)}
          className="w-40 h-40 bg-white rounded-lg border border-zinc-200 p-2 flex items-center justify-center hover:ring-2 hover:ring-[#0F4C45] transition-shadow"
          aria-label={`Perbesar QR ${member.namaLengkap}`}
        >
          {qrUrl ? (
            <img
              src={qrUrl}
              alt={`QR Code ${member.namaLengkap}`}
              className="w-full h-full object-contain"
            />
          ) : (
            <div className="w-6 h-6 border-2 border-[#0F4C45] border-t-transparent rounded-full animate-spin" />
          )}
        </button>

        <h3 className="mt-3 text-sm font-semibold text-zinc-900 dark:text-zinc-100 line-clamp-2 leading-snug">
          {member.namaLengkap}
        </h3>
        <p className="mt-1 text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
          {member.nia || '-'} · {member.kodeUpa || '-'}
        </p>
        {loc && (
          <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400 truncate max-w-full">
            {loc}
          </p>
        )}
        {member.hasLocalUpdate && (
          <span className="mt-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
            Data Diperbarui
          </span>
        )}
      </div>

      <div className="no-print px-3 py-2 border-t border-zinc-100 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onPreview(member)}
          className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 rounded-md"
        >
          <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
          Detail QR
        </button>
        <button
          type="button"
          onClick={() => void downloadMemberQrPng(member, mode, spreadsheetId)}
          className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 text-xs font-medium text-white bg-[#0F4C45] hover:bg-[#0c3f39] rounded-md"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          PNG
        </button>
      </div>
    </article>
  );
}

function QrPreviewModal({
  member,
  mode,
  onModeChange,
  spreadsheetId,
  privacyMask,
  onClose,
  onSelectMember,
}: {
  member: Member;
  mode: QrContentMode;
  onModeChange: (m: QrContentMode) => void;
  spreadsheetId?: string;
  privacyMask: boolean;
  onClose: () => void;
  onSelectMember: (m: Member) => void;
}) {
  const [qrUrl, setQrUrl] = useState('');
  const [copied, setCopied] = useState(false);

  const payload = useMemo(
    () => buildPeloporQrText(member, mode, spreadsheetId),
    [member, mode, spreadsheetId]
  );

  useEffect(() => {
    let cancelled = false;
    void generateQrDataUrl(payload, 360).then((url) => {
      if (!cancelled) setQrUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [payload]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(payload);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
      <div
        className="absolute inset-0 bg-black/50"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`QR Code ${member.namaLengkap}`}
        className="relative w-full max-w-md bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden"
      >
        <div
          className={`px-5 py-3.5 flex items-center justify-between ${getJenjangBadgeClass(
            member.jenjang
          )}`}
        >
          <div>
            <p className="text-[11px] font-semibold opacity-90 uppercase tracking-wide">
              QR Anggota Pelopor · {member.jenjang}
            </p>
            <h2 className="font-display text-base font-bold leading-snug">
              {member.namaLengkap}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md hover:bg-white/20"
            aria-label="Tutup modal QR"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4 text-center">
          <div className="inline-flex p-1 bg-zinc-100 dark:bg-zinc-800 rounded-lg text-xs">
            <button
              type="button"
              onClick={() => onModeChange('profile')}
              className={`px-3 py-1 rounded-md font-medium transition-colors ${
                mode === 'profile'
                  ? 'bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              Profil Anggota
            </button>
            <button
              type="button"
              onClick={() => onModeChange('update_link')}
              className={`px-3 py-1 rounded-md font-medium transition-colors ${
                mode === 'update_link'
                  ? 'bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              Link Update Data
            </button>
          </div>

          <div className="w-56 h-56 mx-auto bg-white border border-zinc-200 rounded-xl p-3 flex items-center justify-center">
            {qrUrl ? (
              <img
                src={qrUrl}
                alt={`QR Code ${member.namaLengkap}`}
                className="w-full h-full object-contain"
              />
            ) : (
              <div className="w-7 h-7 border-2 border-[#0F4C45] border-t-transparent rounded-full animate-spin" />
            )}
          </div>

          <div className="text-xs text-zinc-600 dark:text-zinc-400 space-y-1">
            <p className="font-mono">
              NIA: {member.nia || '-'} · UPA: {member.kodeUpa || '-'}
            </p>
            <p>
              {maskPhone(member.noHp, privacyMask)} · {maskEmail(member.email, privacyMask)}
            </p>
            <p className="text-[11px] text-zinc-500">
              {formatAlamatRingkas(
                member.kelurahanTinggal,
                member.kecamatanTinggal,
                member.kabKotaTinggal,
                '',
                member.alamatLengkapTinggal,
                member.rtTinggal,
                member.rwTinggal
              ) || 'Alamat tinggal belum lengkap'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-lg"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  Disalin
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  {mode === 'update_link' ? 'Salin Link' : 'Salin Info'}
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => void downloadMemberQrPng(member, mode, spreadsheetId)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0F4C45] hover:bg-[#0c3f39] rounded-lg"
            >
              <Download className="w-3.5 h-3.5" />
              Unduh PNG
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onSelectMember(member);
            }}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0F4C45] dark:text-emerald-400 hover:underline"
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            Buka Detail & Edit Data Anggota
          </button>
        </div>
      </div>
    </div>
  );
}

export function PeloporView({
  members,
  privacyMask,
  onSelectMember,
  spreadsheetId,
}: PeloporViewProps) {
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [tableDensity, setTableDensity] = useState<TableDensity>('full');
  const [qrMode, setQrMode] = useState<QrContentMode>('profile');
  const [search, setSearch] = useState('');
  const [jenjangFilter, setJenjangFilter] = useState<'ALL' | PeloporJenjang>('ALL');
  const [updateFilter, setUpdateFilter] = useState<UpdateFilter>('ALL');
  const [filterAktivasi, setFilterAktivasi] = useState<'ALL' | 'SUDAH' | 'BELUM'>('ALL');
  const [filterKabKota, setFilterKabKota] = useState('ALL');
  const [filterKecamatan, setFilterKecamatan] = useState('ALL');
  const [filterKelurahan, setFilterKelurahan] = useState('ALL');
  const [sortKey, setSortKey] = useState<SortKey>('jenjang');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [qrPreviewMember, setQrPreviewMember] = useState<Member | null>(null);
  const [exportingPdf, setExportingPdf] = useState<string | null>(null);

  const peloporMembers = useMemo(() => {
    return members.filter((m) =>
      PELOPOR_JENJANGS.includes(norm(m.jenjang) as PeloporJenjang)
    );
  }, [members]);

  const counts = useMemo(() => {
    let utama = 0;
    let dewasa = 0;
    let madya = 0;
    let updated = 0;
    let fullAddr = 0;
    for (const m of peloporMembers) {
      const j = norm(m.jenjang);
      if (j === 'UTAMA') utama += 1;
      else if (j === 'DEWASA') dewasa += 1;
      else if (j === 'MADYA') madya += 1;
      if (m.hasLocalUpdate) updated += 1;
      if ((m.alamatLengkapTinggal ?? '').trim() || (m.rtTinggal ?? '').trim() || (m.rwTinggal ?? '').trim()) {
        fullAddr += 1;
      }
    }
    return { total: peloporMembers.length, utama, dewasa, madya, updated, fullAddr };
  }, [peloporMembers]);

  const kabKotaOptions = useMemo(() => {
    const map = new Map<string, string>();
    peloporMembers.forEach((m) => {
      const val = (m.kabKotaTinggal || m.kabKotaPembinaan).trim();
      if (val && !map.has(norm(val))) map.set(norm(val), val);
    });
    return Array.from(map.entries())
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [peloporMembers]);

  const kecamatanOptions = useMemo(() => {
    const map = new Map<string, string>();
    peloporMembers.forEach((m) => {
      const kab = m.kabKotaTinggal || m.kabKotaPembinaan;
      if (filterKabKota !== 'ALL' && norm(kab) !== filterKabKota) return;
      const val = (m.kecamatanTinggal || m.kecamatanPembinaan).trim();
      if (val && !map.has(norm(val))) map.set(norm(val), val);
    });
    return Array.from(map.entries())
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [peloporMembers, filterKabKota]);

  const kelurahanOptions = useMemo(() => {
    const map = new Map<string, string>();
    peloporMembers.forEach((m) => {
      const kab = m.kabKotaTinggal || m.kabKotaPembinaan;
      const kec = m.kecamatanTinggal || m.kecamatanPembinaan;
      if (filterKabKota !== 'ALL' && norm(kab) !== filterKabKota) return;
      if (filterKecamatan !== 'ALL' && norm(kec) !== filterKecamatan) return;
      const val = (m.kelurahanTinggal || m.kelurahanPembinaan).trim();
      if (val && !map.has(norm(val))) map.set(norm(val), val);
    });
    return Array.from(map.entries())
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [peloporMembers, filterKabKota, filterKecamatan]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = peloporMembers.filter((m) => {
      if (jenjangFilter !== 'ALL' && norm(m.jenjang) !== jenjangFilter) return false;
      if (updateFilter === 'UPDATED' && !m.hasLocalUpdate) return false;
      if (updateFilter === 'NOT_UPDATED' && m.hasLocalUpdate) return false;
      if (
        updateFilter === 'MISSING_FULL_ADDRESS' &&
        ((m.alamatLengkapTinggal ?? '').trim() ||
          (m.rtTinggal ?? '').trim() ||
          (m.rwTinggal ?? '').trim())
      ) {
        return false;
      }
      if (filterAktivasi === 'SUDAH' && !isActivated(m)) return false;
      if (filterAktivasi === 'BELUM' && isActivated(m)) return false;

      if (filterKabKota !== 'ALL' || filterKecamatan !== 'ALL' || filterKelurahan !== 'ALL') {
        const kab = m.kabKotaTinggal || m.kabKotaPembinaan;
        const kec = m.kecamatanTinggal || m.kecamatanPembinaan;
        const kel = m.kelurahanTinggal || m.kelurahanPembinaan;
        if (filterKabKota !== 'ALL' && norm(kab) !== filterKabKota) return false;
        if (filterKecamatan !== 'ALL' && norm(kec) !== filterKecamatan) return false;
        if (filterKelurahan !== 'ALL' && norm(kel) !== filterKelurahan) return false;
      }

      if (q) {
        const hit =
          m.namaLengkap.toLowerCase().includes(q) ||
          m.nia.toLowerCase().includes(q) ||
          m.kodeUpa.toLowerCase().includes(q) ||
          m.namaPembimbing.toLowerCase().includes(q) ||
          m.pekerjaan.toLowerCase().includes(q) ||
          m.penghasilan.toLowerCase().includes(q) ||
          m.pendidikan.toLowerCase().includes(q) ||
          m.amanahStruktur.toLowerCase().includes(q) ||
          (m.alamatLengkapTinggal ?? '').toLowerCase().includes(q) ||
          m.kelurahanTinggal.toLowerCase().includes(q) ||
          m.kecamatanTinggal.toLowerCase().includes(q) ||
          m.kelurahanPembinaan.toLowerCase().includes(q) ||
          m.kecamatanPembinaan.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });

    const rank: Record<string, number> = { UTAMA: 1, DEWASA: 2, MADYA: 3 };
    list.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'nama') cmp = a.namaLengkap.localeCompare(b.namaLengkap);
      else if (sortKey === 'jenjang') {
        cmp = (rank[norm(a.jenjang)] ?? 9) - (rank[norm(b.jenjang)] ?? 9);
        if (cmp === 0) cmp = a.namaLengkap.localeCompare(b.namaLengkap);
      } else if (sortKey === 'kecamatan') {
        cmp = (a.kecamatanTinggal || a.kecamatanPembinaan).localeCompare(
          b.kecamatanTinggal || b.kecamatanPembinaan
        );
      } else if (sortKey === 'pembina') {
        cmp = a.namaPembimbing.localeCompare(b.namaPembimbing);
      } else if (sortKey === 'completeness') {
        cmp = a.profileCompleteness - b.profileCompleteness;
      } else if (sortKey === 'aktivasi') {
        cmp = (isActivated(a) ? 1 : 0) - (isActivated(b) ? 1 : 0);
      } else if (sortKey === 'updated') {
        cmp = (a.localUpdatedAt?.getTime() ?? 0) - (b.localUpdatedAt?.getTime() ?? 0);
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [
    peloporMembers,
    search,
    jenjangFilter,
    updateFilter,
    filterAktivasi,
    filterKabKota,
    filterKecamatan,
    filterKelurahan,
    sortKey,
    sortDir,
  ]);

  const qrPageSize = viewMode === 'qr' ? Math.min(pageSize, 24) : pageSize;
  const totalPages = Math.max(1, Math.ceil(filtered.length / qrPageSize));
  const safePage = Math.min(page, totalPages);
  const slice = filtered.slice((safePage - 1) * qrPageSize, safePage * qrPageSize);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir('asc');
    }
    setPage(1);
  };

  const resetFilters = () => {
    setSearch('');
    setJenjangFilter('ALL');
    setUpdateFilter('ALL');
    setFilterAktivasi('ALL');
    setFilterKabKota('ALL');
    setFilterKecamatan('ALL');
    setFilterKelurahan('ALL');
    setPage(1);
  };

  const hasFilters =
    search ||
    jenjangFilter !== 'ALL' ||
    updateFilter !== 'ALL' ||
    filterAktivasi !== 'ALL' ||
    filterKabKota !== 'ALL' ||
    filterKecamatan !== 'ALL' ||
    filterKelurahan !== 'ALL';

  const handleExportQrPdf = async () => {
    if (filtered.length === 0 || exportingPdf) return;
    const label =
      jenjangFilter === 'ALL'
        ? 'Anggota Pelopor (Utama, Dewasa, Madya)'
        : `Anggota Pelopor - Jenjang ${titleCase(jenjangFilter)}`;
    setExportingPdf(`Menyiapkan 0/${filtered.length}...`);
    try {
      await exportPeloporQrPdf(filtered, {
        title: label,
        mode: qrMode,
        spreadsheetId,
        onProgress: (cur, total) => setExportingPdf(`Membuat QR ${cur}/${total}...`),
      });
    } finally {
      setExportingPdf(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl lg:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Anggota Pelopor
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1 tabular-nums">
            Data lengkap Anggota <strong>Utama</strong>, <strong>Dewasa</strong>, dan{' '}
            <strong>Madya</strong> beserta hasil pembaruan dan kode QR ·{' '}
            {filtered.length.toLocaleString('id-ID')} dari{' '}
            {counts.total.toLocaleString('id-ID')} ditampilkan
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 no-print">
          <div className="flex items-center p-1 bg-zinc-200/70 dark:bg-zinc-800 rounded-lg text-xs">
            <button
              type="button"
              onClick={() => {
                setViewMode('table');
                setPage(1);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 font-medium rounded-md transition-colors ${
                viewMode === 'table'
                  ? 'bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" aria-hidden="true" />
              Data Lengkap
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode('qr');
                setPage(1);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 font-medium rounded-md transition-colors ${
                viewMode === 'qr'
                  ? 'bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
              Kartu QR
            </button>
          </div>

          <button
            type="button"
            disabled={filtered.length === 0 || Boolean(exportingPdf)}
            onClick={() => void handleExportQrPdf()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#0F4C45] hover:bg-[#0c3f39] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <QrCode className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            {exportingPdf || `PDF Kartu QR (${filtered.length})`}
          </button>

          {viewMode === 'qr' && (
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 rounded-lg"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              Cetak
            </button>
          )}

          <ExportButtons
            onCsv={() => {
              const p = getFullExportPayload(filtered);
              exportDataset('csv', {
                filename: 'anggota-pelopor-cafepintar',
                sheetName: 'Anggota Pelopor',
                title: 'Data Lengkap Anggota Pelopor (Utama, Dewasa, Madya)',
                headers: p.headers,
                rows: p.rows,
              });
            }}
            onExcel={() => {
              const p = getFullExportPayload(filtered);
              exportDataset('xlsx', {
                filename: 'anggota-pelopor-cafepintar',
                sheetName: 'Anggota Pelopor',
                title: 'Data Lengkap Anggota Pelopor (Utama, Dewasa, Madya)',
                headers: p.headers,
                rows: p.rows,
              });
            }}
            onPdf={() => {
              const compactHeaders = [
                'NIA',
                'Nama Lengkap',
                'Jenjang',
                'No HP',
                'Alamat Tinggal + Update',
                'Pekerjaan',
                'Pembimbing',
                'Data %',
                'Status Update',
              ];
              const compactRows = filtered.map((m) => [
                m.nia || '-',
                m.namaLengkap,
                titleCase(m.jenjang),
                m.noHp || '-',
                formatAlamatRingkas(
                  m.kelurahanTinggal,
                  m.kecamatanTinggal,
                  m.kabKotaTinggal,
                  '',
                  m.alamatLengkapTinggal,
                  m.rtTinggal,
                  m.rwTinggal
                ) || '-',
                m.pekerjaan || '-',
                m.namaPembimbing ? titleCase(m.namaPembimbing) : '-',
                `${m.profileCompleteness}%`,
                m.hasLocalUpdate ? 'Diperbarui' : 'Asli',
              ]);
              exportDataset('pdf', {
                filename: 'anggota-pelopor-cafepintar',
                sheetName: 'Anggota Pelopor',
                title: 'Data Anggota Pelopor Komunitas Cafepintar',
                subtitle: 'Utama, Dewasa, dan Madya beserta hasil pembaruan',
                headers: compactHeaders,
                rows: compactRows,
              });
            }}
          />
        </div>
      </div>

      {/* KPI Strip (click cards to filter Jenjang) */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 no-print">
        <button
          type="button"
          onClick={() => {
            setJenjangFilter('ALL');
            setPage(1);
          }}
          className={`text-left bg-white dark:bg-[#161B22] border rounded-xl p-4 transition-colors ${
            jenjangFilter === 'ALL'
              ? 'border-[#0F4C45] ring-1 ring-[#0F4C45]'
              : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300'
          }`}
        >
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Total Pelopor</p>
          <p className="font-display text-2xl font-bold text-zinc-900 dark:text-zinc-50 tabular-nums mt-1">
            {counts.total.toLocaleString('id-ID')}
          </p>
          <p className="text-[11px] text-zinc-500 mt-0.5 tabular-nums">
            {members.length > 0
              ? `${Math.round((counts.total / members.length) * 100)}% dari seluruh anggota`
              : '-'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setJenjangFilter(jenjangFilter === 'UTAMA' ? 'ALL' : 'UTAMA');
            setPage(1);
          }}
          className={`text-left bg-white dark:bg-[#161B22] border rounded-xl p-4 transition-colors ${
            jenjangFilter === 'UTAMA'
              ? 'border-[#0F4C45] ring-1 ring-[#0F4C45]'
              : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300'
          }`}
        >
          <p className="text-xs font-medium text-[#0F4C45] dark:text-emerald-400">
            Jenjang Utama
          </p>
          <p className="font-display text-2xl font-bold text-zinc-900 dark:text-zinc-50 tabular-nums mt-1">
            {counts.utama.toLocaleString('id-ID')}
          </p>
          <p className="text-[11px] text-zinc-500 mt-0.5">Klik untuk filter QR</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setJenjangFilter(jenjangFilter === 'DEWASA' ? 'ALL' : 'DEWASA');
            setPage(1);
          }}
          className={`text-left bg-white dark:bg-[#161B22] border rounded-xl p-4 transition-colors ${
            jenjangFilter === 'DEWASA'
              ? 'border-blue-700 ring-1 ring-blue-700'
              : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300'
          }`}
        >
          <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
            Jenjang Dewasa
          </p>
          <p className="font-display text-2xl font-bold text-zinc-900 dark:text-zinc-50 tabular-nums mt-1">
            {counts.dewasa.toLocaleString('id-ID')}
          </p>
          <p className="text-[11px] text-zinc-500 mt-0.5">Klik untuk filter QR</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setJenjangFilter(jenjangFilter === 'MADYA' ? 'ALL' : 'MADYA');
            setPage(1);
          }}
          className={`text-left bg-white dark:bg-[#161B22] border rounded-xl p-4 transition-colors ${
            jenjangFilter === 'MADYA'
              ? 'border-amber-700 ring-1 ring-amber-700'
              : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300'
          }`}
        >
          <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
            Jenjang Madya
          </p>
          <p className="font-display text-2xl font-bold text-zinc-900 dark:text-zinc-50 tabular-nums mt-1">
            {counts.madya.toLocaleString('id-ID')}
          </p>
          <p className="text-[11px] text-zinc-500 mt-0.5">Klik untuk filter QR</p>
        </button>

        <div className="col-span-2 lg:col-span-1 bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Hasil Update</p>
          <p className="font-display text-2xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">
            {counts.updated.toLocaleString('id-ID')}
          </p>
          <p className="text-[11px] text-zinc-500 mt-0.5 tabular-nums">
            {counts.fullAddr.toLocaleString('id-ID')} alamat lengkap/RT-RW terisi
          </p>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="no-print bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-zinc-100 dark:border-zinc-800">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-medium text-zinc-500 dark:text-zinc-400">
              Isi Kode QR:
            </span>
            <div className="flex items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-800 rounded-lg">
              <button
                type="button"
                onClick={() => setQrMode('profile')}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  qrMode === 'profile'
                    ? 'bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400'
                }`}
              >
                Profil Anggota
              </button>
              <button
                type="button"
                onClick={() => setQrMode('update_link')}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  qrMode === 'update_link'
                    ? 'bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400'
                }`}
              >
                Link Update Data
              </button>
            </div>
          </div>

          {viewMode === 'table' && (
            <div className="flex items-center gap-2 text-xs">
              <span className="font-medium text-zinc-500 dark:text-zinc-400">
                Tampilan Kolom:
              </span>
              <div className="flex items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setTableDensity('full')}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                    tableDensity === 'full'
                      ? 'bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-sm'
                      : 'text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  Lengkap (Google Form)
                </button>
                <button
                  type="button"
                  onClick={() => setTableDensity('compact')}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                    tableDensity === 'compact'
                      ? 'bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-sm'
                      : 'text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  Ringkas
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Cari nama, NIA, UPA, pembimbing, pekerjaan, atau alamat..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
            />
          </div>
          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-lg whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Reset Filter
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <select
            aria-label="Filter kab/kota pelopor"
            value={filterKabKota}
            onChange={(e) => {
              setFilterKabKota(e.target.value);
              setFilterKecamatan('ALL');
              setFilterKelurahan('ALL');
              setPage(1);
            }}
            className="px-2.5 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100"
          >
            <option value="ALL">Semua Kab/Kota</option>
            {kabKotaOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {titleCase(opt.label)}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter kecamatan pelopor"
            value={filterKecamatan}
            onChange={(e) => {
              setFilterKecamatan(e.target.value);
              setFilterKelurahan('ALL');
              setPage(1);
            }}
            className="px-2.5 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100"
          >
            <option value="ALL">Semua Kecamatan</option>
            {kecamatanOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {titleCase(opt.label)}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter kelurahan pelopor"
            value={filterKelurahan}
            onChange={(e) => {
              setFilterKelurahan(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100"
          >
            <option value="ALL">Semua Kelurahan</option>
            {kelurahanOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {titleCase(opt.label)}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <select
            aria-label="Filter jenjang pelopor"
            value={jenjangFilter}
            onChange={(e) => {
              setJenjangFilter(e.target.value as 'ALL' | PeloporJenjang);
              setPage(1);
            }}
            className="px-2.5 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100"
          >
            <option value="ALL">Semua Jenjang Pelopor (Utama, Dewasa, Madya)</option>
            <option value="UTAMA">Utama ({counts.utama})</option>
            <option value="DEWASA">Dewasa ({counts.dewasa})</option>
            <option value="MADYA">Madya ({counts.madya})</option>
          </select>

          <select
            aria-label="Filter status pembaruan"
            value={updateFilter}
            onChange={(e) => {
              setUpdateFilter(e.target.value as UpdateFilter);
              setPage(1);
            }}
            className="px-2.5 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100"
          >
            <option value="ALL">Semua Status Update</option>
            <option value="UPDATED">Sudah Ada Hasil Update</option>
            <option value="NOT_UPDATED">Belum Ada Update</option>
            <option value="MISSING_FULL_ADDRESS">Alamat Lengkap / RT-RW Kosong</option>
          </select>

          <select
            aria-label="Filter aktivasi pelopor"
            value={filterAktivasi}
            onChange={(e) => {
              setFilterAktivasi(e.target.value as 'ALL' | 'SUDAH' | 'BELUM');
              setPage(1);
            }}
            className="px-2.5 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100"
          >
            <option value="ALL">Semua Status Aktivasi</option>
            <option value="SUDAH">Sudah Aktivasi</option>
            <option value="BELUM">Belum Aktivasi</option>
          </select>
        </div>
      </div>

      {/* VIEW MODE: QR CARDS GRID */}
      {viewMode === 'qr' ? (
        <div className="space-y-4">
          {slice.length === 0 ? (
            <div className="bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-12 text-center text-sm text-zinc-500">
              Tidak ada Anggota Pelopor yang sesuai dengan filter.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {slice.map((m) => (
                <QrCardTile
                  key={`${m.id}-${m.rowIndex}`}
                  member={m}
                  mode={qrMode}
                  spreadsheetId={spreadsheetId}
                  onPreview={setQrPreviewMember}
                />
              ))}
            </div>
          )}
        </div>
      ) : (
        /* VIEW MODE: FULL GOOGLE FORM + UPDATE TABLE */
        <div className="bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto custom-scroll">
            <table
              className={`w-full text-left border-collapse ${
                tableDensity === 'full' ? 'min-w-[1980px]' : 'min-w-[1040px]'
              }`}
            >
              <thead className="bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                <tr>
                  <th className="py-3 px-4 sticky left-0 z-20 bg-zinc-50 dark:bg-zinc-900">
                    <SortHeaderButton
                      label="Nama & NIA"
                      active={sortKey === 'nama'}
                      dir={sortDir}
                      onClick={() => toggleSort('nama')}
                    />
                  </th>
                  <th className="py-3 px-3">
                    <SortHeaderButton
                      label="Jenjang"
                      active={sortKey === 'jenjang'}
                      dir={sortDir}
                      onClick={() => toggleSort('jenjang')}
                    />
                  </th>
                  <th className="py-3 px-3">Kontak (HP & Email)</th>

                  {tableDensity === 'full' && (
                    <>
                      <th className="py-3 px-3">TTL / Usia / Gol. Darah</th>
                      <th className="py-3 px-3">Pernikahan</th>
                      <th className="py-3 px-3">Pendidikan & Lembaga</th>
                    </>
                  )}

                  <th className="py-3 px-3">Pekerjaan & Penghasilan</th>

                  {tableDensity === 'full' && (
                    <>
                      <th className="py-3 px-3">Asuransi & Amanah</th>
                    </>
                  )}

                  <th className="py-3 px-3">
                    <SortHeaderButton
                      label="Alamat Tinggal (+ Update RT/RW)"
                      active={sortKey === 'kecamatan'}
                      dir={sortDir}
                      onClick={() => toggleSort('kecamatan')}
                    />
                  </th>

                  {tableDensity === 'full' && (
                    <>
                      <th className="py-3 px-3">Alamat Pembinaan</th>
                      <th className="py-3 px-3">Alamat KTP</th>
                    </>
                  )}

                  <th className="py-3 px-3">
                    <SortHeaderButton
                      label="UPA & Pembimbing"
                      active={sortKey === 'pembina'}
                      dir={sortDir}
                      onClick={() => toggleSort('pembina')}
                    />
                  </th>
                  <th className="py-3 px-3 text-right">
                    <SortHeaderButton
                      label="Data %"
                      active={sortKey === 'completeness'}
                      dir={sortDir}
                      align="right"
                      onClick={() => toggleSort('completeness')}
                    />
                  </th>
                  <th className="py-3 px-3 text-right">
                    <SortHeaderButton
                      label="Aktivasi"
                      active={sortKey === 'aktivasi'}
                      dir={sortDir}
                      align="right"
                      onClick={() => toggleSort('aktivasi')}
                    />
                  </th>
                  <th className="py-3 px-3">
                    <SortHeaderButton
                      label="Status Update"
                      active={sortKey === 'updated'}
                      dir={sortDir}
                      onClick={() => toggleSort('updated')}
                    />
                  </th>
                  <th className="py-3 px-4 text-center no-print">QR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80 text-xs">
                {slice.length === 0 ? (
                  <tr>
                    <td
                      colSpan={tableDensity === 'full' ? 16 : 10}
                      className="py-12 text-center text-zinc-500 dark:text-zinc-400"
                    >
                      Tidak ada Anggota Pelopor yang sesuai dengan filter saat ini.
                    </td>
                  </tr>
                ) : (
                  slice.map((m) => {
                    const active = isActivated(m);
                    const rtRw = [
                      m.rtTinggal ? `RT ${m.rtTinggal}` : '',
                      m.rwTinggal ? `RW ${m.rwTinggal}` : '',
                    ]
                      .filter(Boolean)
                      .join('/');
                    return (
                      <tr
                        key={`${m.id}-${m.rowIndex}`}
                        onClick={() => onSelectMember(m)}
                        className="cursor-pointer group hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors"
                      >
                        <td className="py-3 px-4 sticky left-0 z-10 bg-white dark:bg-[#161B22] group-hover:bg-zinc-50 dark:group-hover:bg-zinc-800/50 max-w-[230px]">
                          <p className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                            {m.namaLengkap}
                          </p>
                          <p className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 mt-0.5">
                            {m.nia || '-'} · {m.jk || '-'}
                          </p>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap align-top">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold ${getJenjangBadgeClass(
                              m.jenjang
                            )}`}
                          >
                            {titleCase(m.jenjang)}
                          </span>
                          {m.usiaJenjang !== null && (
                            <p className="text-[11px] text-zinc-400 mt-0.5">
                              {m.usiaJenjang} thn
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-3 align-top max-w-[200px]">
                          <p className="font-mono text-zinc-800 dark:text-zinc-200 truncate">
                            {maskPhone(m.noHp, privacyMask)}
                          </p>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                            {maskEmail(m.email, privacyMask)}
                          </p>
                        </td>

                        {tableDensity === 'full' && (
                          <>
                            <td className="py-3 px-3 align-top min-w-[165px]">
                              <p className="text-zinc-800 dark:text-zinc-200">
                                {m.tempatLahir || '-'}, {m.tglLahir || '-'}
                              </p>
                              <p className="text-[11px] text-zinc-500 mt-0.5">
                                Usia: {m.usia ?? '-'} · Gol. Darah: {m.golDarah || '-'}
                              </p>
                            </td>
                            <td className="py-3 px-3 align-top whitespace-nowrap text-zinc-700 dark:text-zinc-300">
                              {m.pernikahan || '-'}
                            </td>
                            <td className="py-3 px-3 align-top max-w-[200px]">
                              <p className="font-medium text-zinc-800 dark:text-zinc-200 truncate">
                                {m.pendidikan || '-'}
                              </p>
                              <p className="text-[11px] text-zinc-500 truncate mt-0.5">
                                {m.lembagaPendidikan || '-'}
                              </p>
                            </td>
                          </>
                        )}

                        <td className="py-3 px-3 align-top max-w-[190px]">
                          <p className="font-medium text-zinc-800 dark:text-zinc-200 truncate">
                            {m.pekerjaan || '-'}
                          </p>
                          <p className="text-[11px] text-zinc-500 truncate mt-0.5">
                            {m.penghasilan || '-'}
                          </p>
                        </td>

                        {tableDensity === 'full' && (
                          <td className="py-3 px-3 align-top max-w-[190px]">
                            <p className="text-zinc-800 dark:text-zinc-200 truncate">
                              {m.asuransiKesehatan || '-'}
                            </p>
                            <p className="text-[11px] text-zinc-500 truncate mt-0.5">
                              {m.amanahStruktur || '-'}
                            </p>
                          </td>
                        )}

                        <td className="py-3 px-3 align-top min-w-[220px] max-w-[260px]">
                          {m.alamatLengkapTinggal && (
                            <p className="font-medium text-zinc-900 dark:text-zinc-100">
                              {m.alamatLengkapTinggal}
                            </p>
                          )}
                          {rtRw && (
                            <p className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                              {rtRw}
                            </p>
                          )}
                          <p className="text-zinc-600 dark:text-zinc-300 mt-0.5">
                            {[
                              m.kelurahanTinggal ? titleCase(m.kelurahanTinggal) : '',
                              m.kecamatanTinggal ? titleCase(m.kecamatanTinggal) : '',
                            ]
                              .filter(Boolean)
                              .join(', ') || '-'}
                          </p>
                          <p className="text-[11px] text-zinc-400">
                            {[
                              m.kabKotaTinggal ? titleCase(m.kabKotaTinggal) : '',
                              m.provinsiTinggal ? titleCase(m.provinsiTinggal) : '',
                            ]
                              .filter(Boolean)
                              .join(', ') || '-'}
                          </p>
                        </td>

                        {tableDensity === 'full' && (
                          <>
                            <td className="py-3 px-3 align-top min-w-[170px] max-w-[220px]">
                              <p className="text-zinc-700 dark:text-zinc-300">
                                {[
                                  m.kelurahanPembinaan ? titleCase(m.kelurahanPembinaan) : '',
                                  m.kecamatanPembinaan ? titleCase(m.kecamatanPembinaan) : '',
                                ]
                                  .filter(Boolean)
                                  .join(', ') || '-'}
                              </p>
                              <p className="text-[11px] text-zinc-400">
                                {m.kabKotaPembinaan ? titleCase(m.kabKotaPembinaan) : '-'}
                              </p>
                            </td>
                            <td className="py-3 px-3 align-top min-w-[170px] max-w-[220px]">
                              <p className="text-zinc-700 dark:text-zinc-300">
                                {[
                                  m.kelurahanKtp ? titleCase(m.kelurahanKtp) : '',
                                  m.kecamatanKtp ? titleCase(m.kecamatanKtp) : '',
                                ]
                                  .filter(Boolean)
                                  .join(', ') || '-'}
                              </p>
                              <p className="text-[11px] text-zinc-400">
                                {m.kabKotaKtp ? titleCase(m.kabKotaKtp) : '-'}
                              </p>
                            </td>
                          </>
                        )}

                        <td className="py-3 px-3 align-top max-w-[180px]">
                          <p className="font-medium text-zinc-800 dark:text-zinc-200 truncate">
                            {m.namaPembimbing ? titleCase(m.namaPembimbing) : '-'}
                          </p>
                          <p className="text-[11px] font-mono text-zinc-500 truncate mt-0.5">
                            {m.kodeUpa || '-'}
                            {m.pjUpa ? ` · PJ: ${titleCase(m.pjUpa)}` : ''}
                          </p>
                        </td>

                        <td className="py-3 px-3 text-right font-mono tabular-nums align-top">
                          <span
                            className={
                              m.profileCompleteness >= 90
                                ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                                : m.profileCompleteness >= 65
                                ? 'text-zinc-800 dark:text-zinc-200'
                                : 'text-amber-700 dark:text-amber-400'
                            }
                          >
                            {m.profileCompleteness}%
                          </span>
                          {m.missingFields.length > 0 && (
                            <p
                              className="font-sans text-[10px] text-zinc-400 truncate max-w-[120px] ml-auto"
                              title={m.missingFields.join(', ')}
                            >
                              Kurang: {m.missingFields.length}
                            </p>
                          )}
                        </td>

                        <td className="py-3 px-3 text-right whitespace-nowrap align-top">
                          <span
                            className={
                              active
                                ? 'font-medium text-emerald-700 dark:text-emerald-400'
                                : 'font-medium text-amber-700 dark:text-amber-400'
                            }
                          >
                            {active ? 'Sudah' : 'Belum'}
                          </span>
                        </td>

                        <td className="py-3 px-3 align-top min-w-[140px]">
                          {m.hasLocalUpdate ? (
                            <div>
                              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                Diperbarui
                              </span>
                              <p className="text-[10px] text-zinc-500 mt-0.5">
                                {formatDateId(m.localUpdatedAt)}
                              </p>
                              {m.localUpdatedByName && (
                                <p className="text-[10px] text-zinc-400 truncate max-w-[130px]">
                                  oleh {m.localUpdatedByName}
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className="text-zinc-400">Data Asli</span>
                          )}
                        </td>

                        <td
                          className="py-3 px-4 text-center align-top no-print"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => setQrPreviewMember(m)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-[#0F4C45] hover:text-white hover:border-[#0F4C45] transition-colors"
                            title={`Lihat QR ${m.namaLengkap}`}
                          >
                            <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>QR</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Pagination */}
      <div className="no-print bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-600 dark:text-zinc-400">
        <div className="flex items-center gap-2 tabular-nums">
          <span>
            Halaman {safePage} dari {totalPages}
          </span>
          <span aria-hidden="true">·</span>
          <select
            aria-label="Baris per halaman pelopor"
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
            }}
            className="px-2 py-1 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded text-zinc-900 dark:text-zinc-100"
          >
            <option value={12}>12 per halaman</option>
            <option value={25}>25 per halaman</option>
            <option value={50}>50 per halaman</option>
            <option value={100}>100 per halaman</option>
          </select>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40"
          >
            <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Sebelumnya
          </button>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40"
          >
            Berikutnya
            <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* QR Preview Modal */}
      {qrPreviewMember && (
        <QrPreviewModal
          member={qrPreviewMember}
          mode={qrMode}
          onModeChange={setQrMode}
          spreadsheetId={spreadsheetId}
          privacyMask={privacyMask}
          onClose={() => setQrPreviewMember(null)}
          onSelectMember={onSelectMember}
        />
      )}
    </div>
  );
}

import { useMemo, useState } from 'react';
import {
  Search,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  MessageCircle,
  FileSpreadsheet,
  CheckCircle2,
  X,
  PlugZap,
  Share2,
  Link2,
  Check,
  Copy,
  ExternalLink,
} from 'lucide-react';
import type { Member } from '../types/community';
import {
  JENJANG_ORDER,
  isActivated,
  maskPhone,
  titleCase,
} from '../lib/analytics';
import {
  getSavedAppsScriptUrl,
  isValidAppsScriptUrl,
} from '../lib/appsScriptBridge';
import {
  downloadExcel,
  exportDataset,
  getMemberExportPayload,
} from '../lib/exports';
import { getMemberKey } from '../lib/firestoreDb';
import {
  SheetsApiError,
  batchUpdateMembersInSheet,
} from '../lib/sheetsApi';
import {
  buildMemberUpdateLink,
  buildMemberWaMessage,
  buildWaUpdatePageUrl,
  buildWaUrl,
  getSavedUpdateLinkTemplate,
  getSavedWaFieldOptions,
  getSavedWaTemplate,
  loadWaSentLog,
  normalizeIndonesianPhone,
  saveUpdateLinkTemplate,
} from '../lib/whatsapp';
import { ExportButtons } from './ExportButtons';
import { ShareDirectoryModal } from './ShareDirectoryModal';
import { SheetBridgeModal } from './SheetBridgeModal';
import { SortHeaderButton } from './SortHeaderButton';
import { WhatsAppRequestModal } from './WhatsAppRequestModal';

interface DirectoryViewProps {
  members: Member[];
  privacyMask: boolean;
  onSelectMember: (member: Member) => void;
  accessToken?: string;
  spreadsheetId?: string;
  memberTabTitle?: string;
  onSheetUpdated?: () => void;
  onAuthExpired?: (notice?: string) => void;
  canManageDirectoryAccess?: boolean;
}

type SortKey =
  | 'nama'
  | 'jenjang'
  | 'wilayah'
  | 'tinggal'
  | 'ktp'
  | 'pembina'
  | 'usia'
  | 'completeness'
  | 'aktivasi';
type AddressMode = 'pembinaan' | 'tinggal' | 'ktp' | 'all';
type AddressCompare =
  | 'ALL'
  | 'TINGGAL_BEDA_PEMBINAAN'
  | 'KTP_BEDA_TINGGAL'
  | 'TINGGAL_KOSONG'
  | 'ALAMAT_LENGKAP_KOSONG'
  | 'SUDAH_DIPERBARUI'
  | 'KTP_KOSONG';

function getAddressFields(m: Member, kind: 'pembinaan' | 'tinggal' | 'ktp') {
  if (kind === 'tinggal') {
    return {
      kode: m.kodeAlamatTinggal,
      provinsi: m.provinsiTinggal,
      kabKota: m.kabKotaTinggal,
      kecamatan: m.kecamatanTinggal,
      kelurahan: m.kelurahanTinggal,
    };
  }
  if (kind === 'ktp') {
    return {
      kode: m.kodeAlamatKtp,
      provinsi: m.provinsiKtp,
      kabKota: m.kabKotaKtp,
      kecamatan: m.kecamatanKtp,
      kelurahan: m.kelurahanKtp,
    };
  }
  return {
    kode: m.kodeAlamatPembinaan,
    provinsi: m.provinsiPembinaan,
    kabKota: m.kabKotaPembinaan,
    kecamatan: m.kecamatanPembinaan,
    kelurahan: m.kelurahanPembinaan,
  };
}

function norm(s: string): string {
  return s.trim().toUpperCase();
}

function renderAddressCell(m: Member, kind: 'pembinaan' | 'tinggal' | 'ktp') {
  const addr = getAddressFields(m, kind);
  const detail = kind === 'tinggal' ? (m.alamatLengkapTinggal ?? '').trim() : '';
  const rtRw =
    kind === 'tinggal'
      ? [
          m.rtTinggal ? `RT ${m.rtTinggal}` : '',
          m.rwTinggal ? `RW ${m.rwTinggal}` : '',
        ]
          .filter(Boolean)
          .join('/')
      : '';
  const hasAny =
    detail ||
    rtRw ||
    addr.kelurahan ||
    addr.kecamatan ||
    addr.kabKota ||
    addr.provinsi ||
    addr.kode;

  if (!hasAny) {
    return (
      <span className="text-xs text-zinc-400 dark:text-zinc-500">
        Belum terisi
      </span>
    );
  }

  return (
    <div className="min-w-[165px] max-w-[240px]">
      {detail && (
        <p
          className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate"
          title={detail}
        >
          {detail}
        </p>
      )}
      {rtRw && (
        <p className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
          {rtRw}
        </p>
      )}
      <p
        className={`text-xs truncate ${
          detail
            ? 'text-zinc-600 dark:text-zinc-300 mt-0.5'
            : 'font-medium text-zinc-800 dark:text-zinc-200'
        }`}
      >
        {addr.kelurahan ? titleCase(addr.kelurahan) : '-'}
        {addr.kecamatan ? `, ${titleCase(addr.kecamatan)}` : ''}
      </p>
      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
        {[
          addr.kabKota ? titleCase(addr.kabKota) : '',
          addr.provinsi ? titleCase(addr.provinsi) : '',
        ]
          .filter(Boolean)
          .join(', ') || '-'}
      </p>
      {addr.kode && (
        <p className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500 truncate">
          {addr.kode}
        </p>
      )}
    </div>
  );
}

const ADDRESS_MODE_LABEL: Record<AddressMode, string> = {
  pembinaan: 'Alamat Pembinaan',
  tinggal: 'Alamat Tinggal',
  ktp: 'Alamat KTP',
  all: 'Semua (3 Alamat)',
};

export function DirectoryView({
  members,
  privacyMask,
  onSelectMember,
  accessToken,
  spreadsheetId,
  memberTabTitle,
  onSheetUpdated,
  onAuthExpired,
  canManageDirectoryAccess = false,
}: DirectoryViewProps) {
  const [search, setSearch] = useState('');
  const [addressMode, setAddressMode] = useState<AddressMode>('pembinaan');
  const [addressCompare, setAddressCompare] = useState<AddressCompare>('ALL');
  const [filterKabKota, setFilterKabKota] = useState('ALL');
  const [filterKecamatan, setFilterKecamatan] = useState('ALL');
  const [filterKelurahan, setFilterKelurahan] = useState('ALL');
  const [filterJenjang, setFilterJenjang] = useState('ALL');
  const [filterAktivasi, setFilterAktivasi] = useState<'ALL' | 'SUDAH' | 'BELUM'>('ALL');
  const [filterJk, setFilterJk] = useState<'ALL' | 'L' | 'P'>('ALL');
  const [filterAmanah, setFilterAmanah] = useState<'ALL' | 'AKTIF'>('ALL');
  const [sortKey, setSortKey] = useState<SortKey>('nama');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [waModalOpen, setWaModalOpen] = useState(false);
  const [bridgeModalOpen, setBridgeModalOpen] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [bridgeUrl, setBridgeUrl] = useState<string>(() =>
    getSavedAppsScriptUrl()
  );
  const bridgeConnected = isValidAppsScriptUrl(bridgeUrl);
  const [customLinkTemplate, setCustomLinkTemplate] = useState<string>(() =>
    getSavedUpdateLinkTemplate()
  );
  const dedicatedWaUrl = useMemo(
    () => buildWaUpdatePageUrl(spreadsheetId),
    [spreadsheetId]
  );
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());
  const [syncConfirmOpen, setSyncConfirmOpen] = useState(false);
  const [syncingSheet, setSyncingSheet] = useState(false);
  const [syncNotice, setSyncNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [copiedWaLink, setCopiedWaLink] = useState(false);

  const handleLinkTemplateChange = (value: string) => {
    setCustomLinkTemplate(value);
    saveUpdateLinkTemplate(value);
  };

  const toggleSelectMember = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const clearSelection = () => setSelectedKeys(new Set());

  const selectedMembers = useMemo(
    () => members.filter((m) => selectedKeys.has(getMemberKey(m))),
    [members, selectedKeys]
  );

  const pendingSyncMembers = useMemo(
    () => members.filter((m) => m.hasLocalUpdate),
    [members]
  );

  const handleBatchSyncToSheet = async () => {
    if (!accessToken || !spreadsheetId || pendingSyncMembers.length === 0) return;
    setSyncingSheet(true);
    setSyncNotice(null);
    try {
      const payloads = pendingSyncMembers.map((m) => ({
        memberKey: getMemberKey(m),
        nia: m.nia,
        namaLengkap: m.namaLengkap,
        alamatLengkapTinggal: m.alamatLengkapTinggal ?? '',
        rtTinggal: m.rtTinggal ?? '',
        rwTinggal: m.rwTinggal ?? '',
        kodeAlamatTinggal: m.kodeAlamatTinggal,
        kelurahanTinggal: m.kelurahanTinggal,
        kecamatanTinggal: m.kecamatanTinggal,
        kabKotaTinggal: m.kabKotaTinggal,
        provinsiTinggal: m.provinsiTinggal,
        kelurahanKtp: m.kelurahanKtp,
        kecamatanKtp: m.kecamatanKtp,
        kabKotaKtp: m.kabKotaKtp,
        provinsiKtp: m.provinsiKtp,
        pekerjaan: m.pekerjaan,
        penghasilan: m.penghasilan,
        pendidikan: m.pendidikan,
        asuransiKesehatan: m.asuransiKesehatan,
        noHp: m.noHp,
        email: m.email,
      }));
      const res = await batchUpdateMembersInSheet(
        accessToken,
        spreadsheetId,
        payloads,
        memberTabTitle
      );
      setSyncConfirmOpen(false);
      onSheetUpdated?.();
      const extraColText =
        res.addedColumns.length > 0
          ? ` Kolom baru dibuat: ${res.addedColumns.join(', ')}.`
          : '';
      const notFoundText =
        res.notFound.length > 0
          ? ` (${res.notFound.length} baris tidak ditemukan.)`
          : '';
      setSyncNotice({
        type: 'success',
        text:
          res.updatedCount > 0
            ? `${res.updatedCount} anggota berhasil disinkronkan ke Google Sheets (${res.tabTitle}).${extraColText}${notFoundText}`
            : `Seluruh data pembaruan sudah sama dengan isi Google Sheets (${res.tabTitle}).${notFoundText}`,
      });
    } catch (err) {
      setSyncConfirmOpen(false);
      if (err instanceof SheetsApiError && err.status === 401) {
        onAuthExpired?.(err.message);
        return;
      }
      setSyncNotice({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal menyinkronkan data ke Google Sheets.',
      });
    } finally {
      setSyncingSheet(false);
    }
  };

  const activeAddressKind: 'pembinaan' | 'tinggal' | 'ktp' =
    addressMode === 'all' ? 'pembinaan' : addressMode;

  const kabKotaOptions = useMemo(() => {
    const map = new Map<string, string>();
    members.forEach((m) => {
      const val = getAddressFields(m, activeAddressKind).kabKota.trim();
      if (val && !map.has(norm(val))) map.set(norm(val), val);
    });
    return Array.from(map.entries())
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [members, activeAddressKind]);

  const kecamatanOptions = useMemo(() => {
    const map = new Map<string, string>();
    members.forEach((m) => {
      const addr = getAddressFields(m, activeAddressKind);
      if (filterKabKota !== 'ALL' && norm(addr.kabKota) !== filterKabKota) return;
      const val = addr.kecamatan.trim();
      if (val && !map.has(norm(val))) map.set(norm(val), val);
    });
    return Array.from(map.entries())
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [members, activeAddressKind, filterKabKota]);

  const kelurahanOptions = useMemo(() => {
    const map = new Map<string, string>();
    members.forEach((m) => {
      const addr = getAddressFields(m, activeAddressKind);
      if (filterKabKota !== 'ALL' && norm(addr.kabKota) !== filterKabKota) return;
      if (filterKecamatan !== 'ALL' && norm(addr.kecamatan) !== filterKecamatan) return;
      const val = addr.kelurahan.trim();
      if (val && !map.has(norm(val))) map.set(norm(val), val);
    });
    return Array.from(map.entries())
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [members, activeAddressKind, filterKabKota, filterKecamatan]);

  const jenjangOptions = useMemo(() => {
    const set = new Set<string>();
    members.forEach((m) => {
      if (m.jenjang) set.add(m.jenjang);
    });
    return Array.from(set).sort((a, b) => {
      const ia = JENJANG_ORDER.indexOf(a);
      const ib = JENJANG_ORDER.indexOf(b);
      return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
    });
  }, [members]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = members.filter((m) => {
      if (
        filterKabKota !== 'ALL' ||
        filterKecamatan !== 'ALL' ||
        filterKelurahan !== 'ALL'
      ) {
        const addr = getAddressFields(m, activeAddressKind);
        if (filterKabKota !== 'ALL' && norm(addr.kabKota) !== filterKabKota) {
          return false;
        }
        if (
          filterKecamatan !== 'ALL' &&
          norm(addr.kecamatan) !== filterKecamatan
        ) {
          return false;
        }
        if (
          filterKelurahan !== 'ALL' &&
          norm(addr.kelurahan) !== filterKelurahan
        ) {
          return false;
        }
      }

      if (addressCompare === 'TINGGAL_BEDA_PEMBINAAN') {
        const t = norm(m.kecamatanTinggal);
        const p = norm(m.kecamatanPembinaan);
        if (!t || !p || t === p) return false;
      } else if (addressCompare === 'KTP_BEDA_TINGGAL') {
        const k = norm(m.kecamatanKtp);
        const t = norm(m.kecamatanTinggal);
        if (!k || !t || k === t) return false;
      } else if (addressCompare === 'TINGGAL_KOSONG') {
        if (
          m.kecamatanTinggal.trim() ||
          m.kelurahanTinggal.trim() ||
          m.kabKotaTinggal.trim()
        )
          return false;
      } else if (addressCompare === 'ALAMAT_LENGKAP_KOSONG') {
        if ((m.alamatLengkapTinggal ?? '').trim() || (m.rtTinggal ?? '').trim() || (m.rwTinggal ?? '').trim()) {
          return false;
        }
      } else if (addressCompare === 'SUDAH_DIPERBARUI') {
        if (!m.hasLocalUpdate) return false;
      } else if (addressCompare === 'KTP_KOSONG') {
        if (
          m.kecamatanKtp.trim() ||
          m.kelurahanKtp.trim() ||
          m.kabKotaKtp.trim()
        )
          return false;
      }

      if (filterJenjang !== 'ALL' && m.jenjang !== filterJenjang) return false;
      if (filterAktivasi === 'SUDAH' && !isActivated(m)) return false;
      if (filterAktivasi === 'BELUM' && isActivated(m)) return false;
      if (filterJk !== 'ALL' && m.jk !== filterJk) return false;
      if (filterAmanah === 'AKTIF' && !m.hasAmanahAktif) return false;

      if (q) {
        const hit =
          m.namaLengkap.toLowerCase().includes(q) ||
          m.nia.toLowerCase().includes(q) ||
          m.kodeUpa.toLowerCase().includes(q) ||
          m.namaPembimbing.toLowerCase().includes(q) ||
          m.pekerjaan.toLowerCase().includes(q) ||
          m.penghasilan.toLowerCase().includes(q) ||
          m.amanahStruktur.toLowerCase().includes(q) ||
          // Search across all 3 address categories + full residential address
          (m.alamatLengkapTinggal ?? '').toLowerCase().includes(q) ||
          (m.rtTinggal ?? '').toLowerCase().includes(q) ||
          (m.rwTinggal ?? '').toLowerCase().includes(q) ||
          m.kecamatanPembinaan.toLowerCase().includes(q) ||
          m.kelurahanPembinaan.toLowerCase().includes(q) ||
          m.kabKotaPembinaan.toLowerCase().includes(q) ||
          m.kodeAlamatPembinaan.toLowerCase().includes(q) ||
          m.kecamatanTinggal.toLowerCase().includes(q) ||
          m.kelurahanTinggal.toLowerCase().includes(q) ||
          m.kabKotaTinggal.toLowerCase().includes(q) ||
          m.kodeAlamatTinggal.toLowerCase().includes(q) ||
          m.kecamatanKtp.toLowerCase().includes(q) ||
          m.kelurahanKtp.toLowerCase().includes(q) ||
          m.kabKotaKtp.toLowerCase().includes(q) ||
          m.kodeAlamatKtp.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'nama') cmp = a.namaLengkap.localeCompare(b.namaLengkap);
      else if (sortKey === 'jenjang') {
        const ia = JENJANG_ORDER.indexOf(a.jenjang);
        const ib = JENJANG_ORDER.indexOf(b.jenjang);
        cmp = (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
      } else if (sortKey === 'wilayah') {
        const ka = getAddressFields(a, activeAddressKind).kecamatan;
        const kb = getAddressFields(b, activeAddressKind).kecamatan;
        cmp = ka.localeCompare(kb);
      } else if (sortKey === 'tinggal') {
        cmp = a.kecamatanTinggal.localeCompare(b.kecamatanTinggal);
      } else if (sortKey === 'ktp') {
        cmp = a.kecamatanKtp.localeCompare(b.kecamatanKtp);
      } else if (sortKey === 'pembina') {
        cmp = a.namaPembimbing.localeCompare(b.namaPembimbing);
      } else if (sortKey === 'aktivasi') {
        cmp = (isActivated(a) ? 1 : 0) - (isActivated(b) ? 1 : 0);
      } else if (sortKey === 'usia') {
        cmp = (a.usia ?? -1) - (b.usia ?? -1);
      } else if (sortKey === 'completeness') {
        cmp = a.profileCompleteness - b.profileCompleteness;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return list;
  }, [
    members,
    search,
    activeAddressKind,
    addressCompare,
    filterKabKota,
    filterKecamatan,
    filterKelurahan,
    filterJenjang,
    filterAktivasi,
    filterJk,
    filterAmanah,
    sortKey,
    sortDir,
  ]);

  const waTargetMembers =
    selectedMembers.length > 0 ? selectedMembers : filtered;

  const validWaTargetMembers = useMemo(
    () => waTargetMembers.filter((m) => Boolean(normalizeIndonesianPhone(m.noHp))),
    [waTargetMembers]
  );

  const handleExportWaQueueExcel = () => {
    if (privacyMask || validWaTargetMembers.length === 0) return;
    const fieldOpts = getSavedWaFieldOptions();
    const template = getSavedWaTemplate(fieldOpts);
    const sentLog = loadWaSentLog();

    const headers = [
      'NIA',
      'Nama Lengkap',
      'No HP',
      'Nomor WA (62)',
      'Kecamatan Tinggal',
      'Kelurahan Tinggal',
      'Status Kirim WA',
      'Link Form Update',
      'Pesan Permintaan',
      'Tautan WhatsApp (wa.me)',
    ];
    const rows = validWaTargetMembers.map((m) => {
      const key = getMemberKey(m);
      const updateLink = buildMemberUpdateLink(
        m,
        customLinkTemplate,
        spreadsheetId,
        fieldOpts,
        bridgeUrl
      );
      const msg = buildMemberWaMessage(
        m,
        template,
        customLinkTemplate,
        spreadsheetId,
        fieldOpts,
        bridgeUrl
      );
      return [
        m.nia,
        m.namaLengkap,
        m.noHp,
        normalizeIndonesianPhone(m.noHp) ?? '',
        m.kecamatanTinggal,
        m.kelurahanTinggal,
        sentLog[key]
          ? `Sudah (${new Date(sentLog[key]).toLocaleDateString('id-ID')})`
          : 'Belum',
        updateLink,
        msg,
        buildWaUrl(m.noHp, msg) ?? '',
      ];
    });
    downloadExcel(
      'daftar-permintaan-wa-cafepintar',
      'Antrean WA',
      headers,
      rows
    );
  };

  const handleCopyWaPageLink = async () => {
    try {
      await navigator.clipboard.writeText(buildWaUpdatePageUrl(spreadsheetId));
      setCopiedWaLink(true);
      setTimeout(() => setCopiedWaLink(false), 1800);
    } catch {
      // Ignore
    }
  };

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const slice = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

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
    setAddressCompare('ALL');
    setFilterKabKota('ALL');
    setFilterKecamatan('ALL');
    setFilterKelurahan('ALL');
    setFilterJenjang('ALL');
    setFilterAktivasi('ALL');
    setFilterJk('ALL');
    setFilterAmanah('ALL');
    setPage(1);
  };

  const hasFilters =
    search ||
    addressCompare !== 'ALL' ||
    filterKabKota !== 'ALL' ||
    filterKecamatan !== 'ALL' ||
    filterKelurahan !== 'ALL' ||
    filterJenjang !== 'ALL' ||
    filterAktivasi !== 'ALL' ||
    filterJk !== 'ALL' ||
    filterAmanah !== 'ALL';

  const colSpan = (addressMode === 'all' ? 9 : 7) + 1;

  const pageKeys = slice.map((m) => getMemberKey(m));
  const allPageSelected =
    pageKeys.length > 0 && pageKeys.every((k) => selectedKeys.has(k));

  const toggleSelectPage = () => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (allPageSelected) {
        pageKeys.forEach((k) => next.delete(k));
      } else {
        pageKeys.forEach((k) => next.add(k));
      }
      return next;
    });
  };

  const selectAllFiltered = () => {
    setSelectedKeys(new Set(filtered.map((m) => getMemberKey(m))));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl lg:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Direktori Anggota
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1 tabular-nums">
            {filtered.length.toLocaleString('id-ID')} dari {members.length.toLocaleString('id-ID')} anggota ditampilkan
            {privacyMask ? ' · Mode privasi aktif (kontak disamarkan)' : ''} · Centang anggota lalu klik <strong>Kirim WA</strong> untuk meminta pembaruan.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canManageDirectoryAccess && (
            <button
              type="button"
              onClick={() => setShareModalOpen(true)}
              className="no-print inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#161B22] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
              title="Salin link khusus tab Direktori Anggota dan kelola akun Google yang diizinkan"
            >
              <Share2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Bagikan Link
            </button>
          )}
          {pendingSyncMembers.length > 0 && accessToken && spreadsheetId && (
            <button
              type="button"
              onClick={() => setSyncConfirmOpen(true)}
              className="no-print inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#0F4C45] hover:bg-[#0c3f39] rounded-lg transition-colors whitespace-nowrap"
              title="Kirim seluruh pembaruan data anggota dari dashboard langsung ke Google Sheets"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Sinkron ke Sheet ({pendingSyncMembers.length.toLocaleString('id-ID')})
            </button>
          )}
          <button
            type="button"
            disabled={privacyMask || validWaTargetMembers.length === 0}
            onClick={handleExportWaQueueExcel}
            className="no-print inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-950/70 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap"
            title={
              privacyMask
                ? 'Nonaktifkan mode privasi (Samarkan Kontak) untuk mengunduh tautan Excel WA'
                : 'Unduh file Excel berisi daftar anggota, pesan, dan tautan WhatsApp (wa.me)'
            }
          >
            <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            Unduh Daftar & Tautan Excel
          </button>
          <button
            type="button"
            onClick={() => setWaModalOpen(true)}
            className="no-print inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap"
            title="Siapkan pesan WhatsApp berisi link khusus update data untuk anggota yang dipilih"
          >
            <MessageCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            {selectedMembers.length > 0
              ? `Kirim WA Terpilih (${selectedMembers.length.toLocaleString('id-ID')})`
              : `Minta Update WA (${filtered.length.toLocaleString('id-ID')})`}
          </button>
          <ExportButtons
            onCsv={() => {
              const p = getMemberExportPayload(filtered, false);
              exportDataset('csv', {
                filename: 'direktori-cafepintar',
                sheetName: 'Direktori Anggota',
                title: 'Direktori Anggota Komunitas Cafepintar',
                headers: p.headers,
                rows: p.rows,
              });
            }}
            onExcel={() => {
              const p = getMemberExportPayload(filtered, false);
              exportDataset('xlsx', {
                filename: 'direktori-cafepintar',
                sheetName: 'Direktori Anggota',
                title: 'Direktori Anggota Komunitas Cafepintar',
                headers: p.headers,
                rows: p.rows,
              });
            }}
            onPdf={() => {
              const p = getMemberExportPayload(filtered, true);
              exportDataset('pdf', {
                filename: 'direktori-cafepintar',
                sheetName: 'Direktori Anggota',
                title: 'Direktori Anggota Komunitas Cafepintar',
                subtitle: `Mode ${ADDRESS_MODE_LABEL[addressMode]}`,
                headers: p.headers,
                rows: p.rows,
              });
            }}
          />
        </div>
      </div>

      {syncNotice && (
        <div
          role={syncNotice.type === 'error' ? 'alert' : 'status'}
          className={`px-4 py-3 rounded-lg border text-xs flex items-center justify-between gap-3 ${
            syncNotice.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/60 text-rose-900 dark:text-rose-200'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {syncNotice.type === 'success' && (
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            {syncNotice.text}
          </span>
          <button
            type="button"
            onClick={() => setSyncNotice(null)}
            className="text-current opacity-70 hover:opacity-100"
            aria-label="Tutup pemberitahuan"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* WA Link & Google Sheet Bridge Settings */}
      <div className="no-print space-y-3">
        {/* 1. Dedicated WA Page Share Link */}
        <div className="px-4 py-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/80 dark:border-emerald-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Link Khusus Halaman Kirim Permintaan Update WA
            </p>
            <p
              className="text-[11px] font-mono text-emerald-800/90 dark:text-emerald-300/90 truncate mt-0.5"
              title={dedicatedWaUrl}
            >
              {dedicatedWaUrl}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyWaPageLink()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium text-white bg-[#0F4C45] hover:bg-[#0c3f39] rounded-md whitespace-nowrap transition-colors"
            >
              {copiedWaLink ? (
                <>
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  Link Disalin
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  Salin Link
                </>
              )}
            </button>
            <a
              href={dedicatedWaUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800 dark:text-emerald-200 bg-white dark:bg-[#0D1117] border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 rounded-md whitespace-nowrap transition-colors"
              title="Buka halaman khusus Permintaan Update WA di tab baru"
            >
              Buka
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          </div>
        </div>

        {/* 2. Google Sheet Bridge Status */}
        <div className="px-4 py-3 rounded-xl bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
              <PlugZap
                className="w-3.5 h-3.5 text-[#0F4C45] dark:text-emerald-400"
                aria-hidden="true"
              />
              <span>Koneksi Otomatis Link → Google Sheets (Tanpa Login Anggota)</span>
            </div>
            <button
              type="button"
              onClick={() => setBridgeModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-white bg-[#0F4C45] hover:bg-[#0c3f39] rounded-md whitespace-nowrap"
            >
              {bridgeConnected ? 'Kelola Koneksi Sheet' : 'Hubungkan ke Google Sheet'}
            </button>
          </div>
          <p className="text-[11px] leading-relaxed text-zinc-600 dark:text-zinc-400">
            {bridgeConnected ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                Aktif! Anggota yang mengisi link WA langsung tersimpan ke baris Google Sheets mereka tanpa perlu login Google.
              </span>
            ) : (
              <>
                Belum dihubungkan. Klik <strong>Hubungkan ke Google Sheet</strong> (panduan 3 langkah dengan Google Apps Script gratis) agar isian anggota langsung masuk ke Google Sheet sumber tanpa perlu akses Editor.
              </>
            )}
          </p>
        </div>

        {/* 3. Custom Form Link Template */}
        <div className="px-4 py-3 rounded-xl bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="dir-wa-update-link-template"
              className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5"
            >
              <Link2
                className="w-3.5 h-3.5 text-[#0F4C45] dark:text-emerald-400"
                aria-hidden="true"
              />
              Link Form Pembaruan (<code className="font-mono font-normal">{'{link_update}'}</code>)
            </label>
            {customLinkTemplate.trim() && (
              <button
                type="button"
                onClick={() => handleLinkTemplateChange('')}
                className="text-[11px] font-medium text-zinc-500 hover:text-rose-600 dark:hover:text-rose-400"
              >
                Pakai Form Mandiri Default
              </button>
            )}
          </div>
          <input
            id="dir-wa-update-link-template"
            type="url"
            value={customLinkTemplate}
            onChange={(e) => handleLinkTemplateChange(e.target.value)}
            placeholder="Kosongkan untuk Halaman Khusus Anggota Cafepintar, atau tempel URL Google Form..."
            className="w-full px-3 py-2 text-xs bg-zinc-50 dark:bg-[#0D1117] border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
          />
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
            {customLinkTemplate.trim() &&
            /^https?:\/\/.+/i.test(customLinkTemplate.trim()) ? (
              <>
                Menggunakan tautan kustom / <strong>Google Form</strong>. Placeholder:{' '}
                <code className="font-mono">{'{id}'}</code>,{' '}
                <code className="font-mono">{'{nia}'}</code>,{' '}
                <code className="font-mono">{'{nama}'}</code>,{' '}
                <code className="font-mono">{'{kelurahan}'}</code>,{' '}
                <code className="font-mono">{'{kecamatan}'}</code>.
              </>
            ) : (
              <>
                Kosong = otomatis memakai <strong>Halaman Khusus Update Anggota</strong> yang menampilkan data yang dicentang saat kirim WA (URL otomatis memakai host publik <code className="font-mono">ais-pre</code>).
              </>
            )}
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 space-y-3">
        {/* Address Category Segmented Selector */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-zinc-100 dark:border-zinc-800">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              Tampilan Alamat:
            </span>
            <div className="flex flex-wrap items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-800 rounded-lg">
              {(['pembinaan', 'tinggal', 'ktp', 'all'] as AddressMode[]).map(
                (m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setAddressMode(m);
                      setFilterKabKota('ALL');
                      setFilterKecamatan('ALL');
                      setFilterKelurahan('ALL');
                      setPage(1);
                    }}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      addressMode === m
                        ? 'bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-sm'
                        : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                    }`}
                  >
                    {ADDRESS_MODE_LABEL[m]}
                  </button>
                )
              )}
            </div>
          </div>

          <select
            aria-label="Filter perbandingan alamat"
            value={addressCompare}
            onChange={(e) => {
              setAddressCompare(e.target.value as AddressCompare);
              setPage(1);
            }}
            className="px-2.5 py-1.5 text-xs bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
          >
            <option value="ALL">Semua Perbandingan Alamat</option>
            <option value="SUDAH_DIPERBARUI">Data Sudah Diperbarui</option>
            <option value="ALAMAT_LENGKAP_KOSONG">Alamat Lengkap / RT-RW Kosong</option>
            <option value="TINGGAL_BEDA_PEMBINAAN">Tinggal ≠ Pembinaan</option>
            <option value="KTP_BEDA_TINGGAL">KTP ≠ Tinggal</option>
            <option value="TINGGAL_KOSONG">Alamat Tinggal Belum Terisi</option>
            <option value="KTP_KOSONG">Alamat KTP Belum Terisi</option>
          </select>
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
              placeholder="Cari nama, NIA, kode UPA, pembina, atau alamat (pembinaan, tinggal, KTP)..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
            />
          </div>
          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Reset Filter
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <select
            aria-label={`Filter kab/kota ${activeAddressKind}`}
            value={filterKabKota}
            onChange={(e) => {
              setFilterKabKota(e.target.value);
              setFilterKecamatan('ALL');
              setFilterKelurahan('ALL');
              setPage(1);
            }}
            className="px-2.5 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
          >
            <option value="ALL">
              Semua Kab/Kota ({titleCase(activeAddressKind)})
            </option>
            {kabKotaOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {titleCase(opt.label)}
              </option>
            ))}
          </select>

          <select
            aria-label={`Filter kecamatan ${activeAddressKind}`}
            value={filterKecamatan}
            onChange={(e) => {
              setFilterKecamatan(e.target.value);
              setFilterKelurahan('ALL');
              setPage(1);
            }}
            className="px-2.5 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
          >
            <option value="ALL">
              Semua Kecamatan ({titleCase(activeAddressKind)})
            </option>
            {kecamatanOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {titleCase(opt.label)}
              </option>
            ))}
          </select>

          <select
            aria-label={`Filter kelurahan ${activeAddressKind}`}
            value={filterKelurahan}
            onChange={(e) => {
              setFilterKelurahan(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
          >
            <option value="ALL">
              Semua Kelurahan ({titleCase(activeAddressKind)})
            </option>
            {kelurahanOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {titleCase(opt.label)}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <select
            aria-label="Filter jenjang"
            value={filterJenjang}
            onChange={(e) => {
              setFilterJenjang(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
          >
            <option value="ALL">Semua Jenjang</option>
            {jenjangOptions.map((j) => (
              <option key={j} value={j}>
                {titleCase(j)}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter status aktivasi"
            value={filterAktivasi}
            onChange={(e) => {
              setFilterAktivasi(e.target.value as 'ALL' | 'SUDAH' | 'BELUM');
              setPage(1);
            }}
            className="px-2.5 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
          >
            <option value="ALL">Semua Aktivasi</option>
            <option value="SUDAH">Sudah Aktivasi</option>
            <option value="BELUM">Belum Aktivasi</option>
          </select>

          <select
            aria-label="Filter jenis kelamin"
            value={filterJk}
            onChange={(e) => {
              setFilterJk(e.target.value as 'ALL' | 'L' | 'P');
              setPage(1);
            }}
            className="px-2.5 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
          >
            <option value="ALL">Semua Gender</option>
            <option value="P">Perempuan</option>
            <option value="L">Laki-laki</option>
          </select>

          <select
            aria-label="Filter amanah struktur"
            value={filterAmanah}
            onChange={(e) => {
              setFilterAmanah(e.target.value as 'ALL' | 'AKTIF');
              setPage(1);
            }}
            className="px-2.5 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
          >
            <option value="ALL">Semua Amanah</option>
            <option value="AKTIF">Memegang Amanah</option>
          </select>
        </div>
      </div>

      {/* Selection Bar */}
      {selectedMembers.length > 0 && (
        <div className="no-print px-4 py-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3 text-emerald-900 dark:text-emerald-200">
            <span className="font-semibold tabular-nums">
              {selectedMembers.length.toLocaleString('id-ID')} anggota dipilih untuk update
            </span>
            {selectedMembers.length < filtered.length && (
              <button
                type="button"
                onClick={selectAllFiltered}
                className="underline underline-offset-2 font-medium hover:text-[#0F4C45]"
              >
                Pilih semua {filtered.length.toLocaleString('id-ID')} hasil filter
              </button>
            )}
            <button
              type="button"
              onClick={clearSelection}
              className="text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 underline underline-offset-2"
            >
              Hapus pilihan
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={privacyMask || validWaTargetMembers.length === 0}
              onClick={handleExportWaQueueExcel}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 dark:text-emerald-200 bg-white dark:bg-[#0D1117] border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100/60 dark:hover:bg-emerald-950/60 disabled:opacity-40 rounded-md whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
              Unduh Excel WA
            </button>
            <button
              type="button"
              onClick={() => setWaModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-md whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
              Kirim WA ke {selectedMembers.length.toLocaleString('id-ID')} Anggota
            </button>
          </div>
        </div>
      )}

      {/* Data Grid */}
      <div className="bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto custom-scroll">
          <table
            className={`w-full text-left border-collapse ${
              addressMode === 'all' ? 'min-w-[1260px]' : 'min-w-[940px]'
            }`}
          >
            <thead className="bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 text-xs font-semibold text-zinc-600 dark:text-zinc-300">
              <tr>
                <th className="py-3 pl-4 pr-2 w-10 sticky left-0 z-20 bg-zinc-50 dark:bg-zinc-900">
                  <input
                    type="checkbox"
                    checked={allPageSelected}
                    onChange={toggleSelectPage}
                    aria-label="Pilih semua anggota di halaman ini"
                    className="rounded border-zinc-300 text-[#0F4C45] focus:ring-[#0F4C45] cursor-pointer"
                  />
                </th>
                <th className="py-3 px-3 sticky left-10 z-10 bg-zinc-50 dark:bg-zinc-900">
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

                {addressMode === 'all' ? (
                  <>
                    <th className="py-3 px-3">
                      <SortHeaderButton
                        label="1. Alamat Pembinaan"
                        active={sortKey === 'wilayah'}
                        dir={sortDir}
                        onClick={() => toggleSort('wilayah')}
                      />
                    </th>
                    <th className="py-3 px-3">
                      <SortHeaderButton
                        label="2. Alamat Tinggal"
                        active={sortKey === 'tinggal'}
                        dir={sortDir}
                        onClick={() => toggleSort('tinggal')}
                      />
                    </th>
                    <th className="py-3 px-3">
                      <SortHeaderButton
                        label="3. Alamat KTP"
                        active={sortKey === 'ktp'}
                        dir={sortDir}
                        onClick={() => toggleSort('ktp')}
                      />
                    </th>
                  </>
                ) : (
                  <th className="py-3 px-3">
                    <SortHeaderButton
                      label={ADDRESS_MODE_LABEL[addressMode]}
                      active={sortKey === 'wilayah'}
                      dir={sortDir}
                      onClick={() => toggleSort('wilayah')}
                    />
                  </th>
                )}

                <th className="py-3 px-3">
                  <SortHeaderButton
                    label="Unit UPA & Pembina"
                    active={sortKey === 'pembina'}
                    dir={sortDir}
                    onClick={() => toggleSort('pembina')}
                  />
                </th>
                <th className="py-3 px-3 text-right">
                  <SortHeaderButton
                    label="Usia"
                    active={sortKey === 'usia'}
                    dir={sortDir}
                    align="right"
                    onClick={() => toggleSort('usia')}
                  />
                </th>
                <th className="py-3 px-3 text-right">
                  <SortHeaderButton
                    label="Data"
                    active={sortKey === 'completeness'}
                    dir={sortDir}
                    align="right"
                    onClick={() => toggleSort('completeness')}
                  />
                </th>
                <th className="py-3 px-5 text-right">
                  <SortHeaderButton
                    label="Aktivasi"
                    active={sortKey === 'aktivasi'}
                    dir={sortDir}
                    align="right"
                    onClick={() => toggleSort('aktivasi')}
                  />
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80 text-sm">
              {slice.length === 0 ? (
                <tr>
                  <td
                    colSpan={colSpan}
                    className="py-12 text-center text-zinc-500 dark:text-zinc-400"
                  >
                    Tidak ada anggota yang sesuai dengan filter saat ini.
                  </td>
                </tr>
              ) : (
                slice.map((m) => {
                  const active = isActivated(m);
                  const rowKey = getMemberKey(m);
                  const checked = selectedKeys.has(rowKey);
                  return (
                    <tr
                      key={`${m.id}-${m.rowIndex}`}
                      onClick={() => onSelectMember(m)}
                      className={`cursor-pointer group transition-colors ${
                        checked
                          ? 'bg-emerald-50/60 dark:bg-emerald-950/20 hover:bg-emerald-50 dark:hover:bg-emerald-950/35'
                          : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
                      }`}
                    >
                      <td
                        className={`py-2.5 pl-4 pr-2 w-10 sticky left-0 z-20 ${
                          checked
                            ? 'bg-emerald-50/90 dark:bg-emerald-950/40'
                            : 'bg-white dark:bg-[#161B22] group-hover:bg-zinc-50 dark:group-hover:bg-zinc-800/50'
                        }`}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelectMember(rowKey)}
                          aria-label={`Pilih ${m.namaLengkap}`}
                          className="rounded border-zinc-300 text-[#0F4C45] focus:ring-[#0F4C45] cursor-pointer"
                        />
                      </td>
                      <td
                        className={`py-2.5 px-3 sticky left-10 z-10 ${
                          checked
                            ? 'bg-emerald-50/90 dark:bg-emerald-950/40'
                            : 'bg-white dark:bg-[#161B22] group-hover:bg-zinc-50 dark:group-hover:bg-zinc-800/50'
                        }`}
                      >
                        <p className="font-medium text-zinc-900 dark:text-zinc-100 truncate max-w-[220px]">
                          {m.namaLengkap}
                        </p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums mt-0.5">
                          {m.nia || '-'} · {maskPhone(m.noHp, privacyMask)}
                          {m.hasLocalUpdate && (
                            <span className="ml-1.5 font-sans font-medium text-emerald-700 dark:text-emerald-400">
                              · Diperbarui
                            </span>
                          )}
                        </p>
                      </td>
                      <td className="py-2.5 px-3 text-xs text-zinc-700 dark:text-zinc-300 whitespace-nowrap align-top">
                        {titleCase(m.jenjang)}
                        <span className="text-zinc-400 ml-1">· {m.jk || '-'}</span>
                      </td>

                      {addressMode === 'all' ? (
                        <>
                          <td className="py-2.5 px-3 align-top">
                            {renderAddressCell(m, 'pembinaan')}
                          </td>
                          <td className="py-2.5 px-3 align-top">
                            {renderAddressCell(m, 'tinggal')}
                          </td>
                          <td className="py-2.5 px-3 align-top">
                            {renderAddressCell(m, 'ktp')}
                          </td>
                        </>
                      ) : (
                        <td className="py-2.5 px-3 align-top">
                          {renderAddressCell(m, addressMode)}
                        </td>
                      )}

                      <td className="py-2.5 px-3 align-top">
                        <p className="text-xs font-medium text-zinc-800 dark:text-zinc-200 truncate max-w-[180px]">
                          {titleCase(m.namaPembimbing)}
                        </p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono truncate max-w-[180px]">
                          {m.kodeUpa || '-'}
                        </p>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-zinc-700 dark:text-zinc-300 align-top">
                        {m.usia ?? '-'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-zinc-700 dark:text-zinc-300 align-top">
                        {m.profileCompleteness}%
                      </td>
                      <td className="py-2.5 px-5 text-right text-xs whitespace-nowrap align-top">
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
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-5 py-3 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-600 dark:text-zinc-400">
          <div className="flex items-center gap-2 tabular-nums">
            <span>
              Halaman {safePage} dari {totalPages}
            </span>
            <span aria-hidden="true">·</span>
            <select
              aria-label="Baris per halaman"
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="px-2 py-1 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded text-zinc-900 dark:text-zinc-100"
            >
              <option value={25}>25 baris</option>
              <option value={50}>50 baris</option>
              <option value={100}>100 baris</option>
            </select>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Sebelumnya
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Berikutnya
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <WhatsAppRequestModal
        open={waModalOpen}
        onClose={() => setWaModalOpen(false)}
        members={waTargetMembers}
        privacyMask={privacyMask}
        spreadsheetId={spreadsheetId}
        customLinkTemplate={customLinkTemplate}
        bridgeUrl={bridgeUrl}
      />

      <SheetBridgeModal
        open={bridgeModalOpen}
        onClose={() => setBridgeModalOpen(false)}
        spreadsheetUrl={
          spreadsheetId
            ? `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`
            : undefined
        }
        onSaved={(newUrl) => setBridgeUrl(newUrl)}
      />

      {canManageDirectoryAccess && (
        <ShareDirectoryModal
          open={shareModalOpen}
          onClose={() => setShareModalOpen(false)}
          spreadsheetId={spreadsheetId}
        />
      )}

      {syncConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
          <div
            className="absolute inset-0 bg-black/45"
            onClick={() => !syncingSheet && setSyncConfirmOpen(false)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Konfirmasi Sinkronisasi Google Sheets"
            className="relative w-full max-w-md bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-4"
          >
            <h2 className="font-display text-base font-bold text-zinc-900 dark:text-zinc-50">
              Sinkronkan {pendingSyncMembers.length} pembaruan ke Google Sheets?
            </h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Seluruh perubahan data anggota yang tercatat di Dashboard akan
              ditulis langsung ke tab <strong>{memberTabTitle || 'Data Anggota'}</strong>{' '}
              di Google Sheets. Kolom <em>Alamat Lengkap Tinggal</em>,{' '}
              <em>RT Tinggal</em>, dan <em>RW Tinggal</em> akan dibuat otomatis
              jika belum ada.
            </p>
            <div className="max-h-36 overflow-y-auto custom-scroll px-3 py-2 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-700 dark:text-zinc-300 space-y-1">
              {pendingSyncMembers.slice(0, 12).map((m) => (
                <div key={getMemberKey(m)} className="truncate">
                  • {m.namaLengkap} {m.nia ? `(${m.nia})` : ''}
                </div>
              ))}
              {pendingSyncMembers.length > 12 && (
                <div className="text-zinc-500 pt-1">
                  ...dan {(pendingSyncMembers.length - 12).toLocaleString('id-ID')} anggota lainnya
                </div>
              )}
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={syncingSheet}
                onClick={() => setSyncConfirmOpen(false)}
                className="px-3.5 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-lg"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={syncingSheet}
                onClick={() => void handleBatchSyncToSheet()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F4C45] hover:bg-[#0c3f39] disabled:opacity-50 rounded-lg"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                {syncingSheet ? 'Menyinkronkan...' : 'Ya, Sinkronkan ke Sheet'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

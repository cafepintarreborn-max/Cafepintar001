import { useEffect, useMemo, useState } from 'react';
import {
  Printer,
  Search,
  Plus,
  Pencil,
  Trash2,
  ExternalLink,
  X,
} from 'lucide-react';
import type {
  ActivityReportCategory,
  ActivityReportDoc,
  ActivityReportStatus,
  CommunityProgramDoc,
  GenericSheetRow,
  MatrixDrawerState,
  Member,
} from '../types/community';
import {
  JENJANG_ORDER,
  buildGroupReport,
  buildUpaSummaries,
  computeOverviewStats,
  titleCase,
} from '../lib/analytics';
import { exportDataset } from '../lib/exports';
import { ExportButtons } from './ExportButtons';
import { SortHeaderButton } from './SortHeaderButton';
import {
  REPORT_CATEGORIES,
  REPORT_STATUSES,
  type ActivityReportInput,
} from '../lib/firestoreDb';
import {
  createServerReport,
  deleteServerReport,
  listServerPrograms,
  listServerReports,
  updateServerReport,
} from '../lib/appAuth';

interface ReportsViewProps {
  userId: string;
  isAdmin?: boolean;
  members: Member[];
  reportTabTitle: string | null;
  reportHeaders: string[];
  reportRows: GenericSheetRow[];
  lastSyncedAt: Date;
  onOpenDrawer: (drawer: MatrixDrawerState) => void;
}

type MainMode = 'logs' | 'recap';
type RecapTab = 'kecamatan' | 'kelurahan' | 'jenjang' | 'pembina' | 'amanah';

function todayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function makeEmptyForm(): ActivityReportInput {
  return {
    title: '',
    category: 'Kajian & Pembinaan',
    date: todayIso(),
    kecamatan: '',
    kodeUpa: '',
    location: '',
    attendeesCount: 0,
    pic: '',
    summary: '',
    documentationUrl: '',
    status: 'Terkirim',
    programId: '',
  };
}

const REPORT_STATUS_COLOR: Record<ActivityReportStatus, string> = {
  Draft: 'text-zinc-600 dark:text-zinc-400',
  Terkirim: 'text-amber-700 dark:text-amber-400',
  Selesai: 'text-emerald-700 dark:text-emerald-400',
};

export function ReportsView({
  userId,
  isAdmin = false,
  members,
  reportTabTitle,
  reportHeaders,
  reportRows,
  lastSyncedAt,
  onOpenDrawer,
}: ReportsViewProps) {
  const [mode, setMode] = useState<MainMode>('logs');
  const [activeRecapTab, setActiveRecapTab] = useState<RecapTab>('kecamatan');
  const [recapQuery, setRecapQuery] = useState('');

  // Firestore Activity Reports
  const [reports, setReports] = useState<ActivityReportDoc[]>([]);
  const [programs, setPrograms] = useState<CommunityProgramDoc[]>([]);
  const [loadingDb, setLoadingDb] = useState(true);
  const [dbError, setDbError] = useState<string | null>(null);

  // Log filters & sort
  const [logSearch, setLogSearch] = useState('');
  const [logCategory, setLogCategory] = useState<'Semua' | ActivityReportCategory>('Semua');
  const [logStatus, setLogStatus] = useState<'Semua' | ActivityReportStatus>('Semua');
  const [logSortBy, setLogSortBy] = useState<
    'date' | 'title' | 'kecamatan' | 'pic' | 'attendeesCount' | 'status'
  >('date');
  const [logSortDir, setLogSortDir] = useState<'asc' | 'desc'>('desc');

  // Recap sort
  const [recapSortBy, setRecapSortBy] = useState<
    | 'key'
    | 'total'
    | 'perempuan'
    | 'sudah'
    | 'belum'
    | 'aktivasiRate'
    | 'upaCount'
    | 'amanahAktif'
    | 'avgCompleteness'
  >('total');
  const [recapSortDir, setRecapSortDir] = useState<'asc' | 'desc'>('desc');

  // Optional Google Sheet Report tab sort
  const [sheetSortCol, setSheetSortCol] = useState<string | null>(null);
  const [sheetSortDir, setSheetSortDir] = useState<'asc' | 'desc'>('asc');

  const toggleLogSort = (
    key: 'date' | 'title' | 'kecamatan' | 'pic' | 'attendeesCount' | 'status'
  ) => {
    if (logSortBy === key) {
      setLogSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setLogSortBy(key);
      setLogSortDir(key === 'date' || key === 'attendeesCount' ? 'desc' : 'asc');
    }
  };

  const toggleRecapSort = (
    key:
      | 'key'
      | 'total'
      | 'perempuan'
      | 'sudah'
      | 'belum'
      | 'aktivasiRate'
      | 'upaCount'
      | 'amanahAktif'
      | 'avgCompleteness'
  ) => {
    if (recapSortBy === key) {
      setRecapSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setRecapSortBy(key);
      setRecapSortDir(key === 'key' ? 'asc' : 'desc');
    }
  };

  const toggleSheetSort = (col: string) => {
    if (sheetSortCol === col) {
      setSheetSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSheetSortCol(col);
      setSheetSortDir('asc');
    }
  };

  // Create / edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingDoc, setEditingDoc] = useState<ActivityReportDoc | null>(null);
  const [form, setForm] = useState<ActivityReportInput>(makeEmptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Delete confirm modal
  const [deleteTarget, setDeleteTarget] = useState<ActivityReportDoc | null>(null);
  const [deleting, setDeleting] = useState(false);

  const admin = Boolean(isAdmin);

  const reloadReports = async () => {
    setLoadingDb(true);
    setDbError(null);
    try {
      const items = await listServerReports();
      setReports(items);
    } catch (err) {
      setDbError(err instanceof Error ? err.message : 'Gagal memuat laporan.');
    } finally {
      setLoadingDb(false);
    }
  };

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    setLoadingDb(true);
    setDbError(null);
    void listServerReports()
      .then((items) => {
        if (!cancelled) {
          setReports(items);
          setLoadingDb(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setDbError(err instanceof Error ? err.message : 'Gagal memuat laporan.');
          setLoadingDb(false);
        }
      });
    void listServerPrograms()
      .then((items) => {
        if (!cancelled) setPrograms(items);
      })
      .catch(() => {
        // Optional dropdown data
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const stats = useMemo(() => computeOverviewStats(members), [members]);

  const kecamatanOptions = useMemo(() => {
    const s = new Set<string>();
    members.forEach((m) => {
      if (m.kecamatanPembinaan) s.add(m.kecamatanPembinaan);
    });
    return Array.from(s).sort();
  }, [members]);

  const upaCodes = useMemo(
    () => buildUpaSummaries(members).map((u) => u.kodeUpa),
    [members]
  );

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return reports.filter((r) => {
      if (logCategory !== 'Semua' && r.category !== logCategory) return false;
      if (logStatus !== 'Semua' && r.status !== logStatus) return false;
      if (q) {
        const hit =
          r.title.toLowerCase().includes(q) ||
          r.kecamatan.toLowerCase().includes(q) ||
          r.kodeUpa.toLowerCase().includes(q) ||
          r.location.toLowerCase().includes(q) ||
          r.pic.toLowerCase().includes(q) ||
          r.summary.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [reports, logSearch, logCategory, logStatus]);

  const sortedLogs = useMemo(() => {
    const dir = logSortDir === 'asc' ? 1 : -1;
    return [...filteredLogs].sort((a, b) => {
      switch (logSortBy) {
        case 'date':
          return a.date.localeCompare(b.date) * dir;
        case 'title':
          return a.title.localeCompare(b.title, 'id') * dir;
        case 'kecamatan':
          return a.kecamatan.localeCompare(b.kecamatan, 'id') * dir;
        case 'pic':
          return a.pic.localeCompare(b.pic, 'id') * dir;
        case 'attendeesCount':
          return (a.attendeesCount - b.attendeesCount) * dir;
        case 'status':
          return a.status.localeCompare(b.status, 'id') * dir;
      }
    });
  }, [filteredLogs, logSortBy, logSortDir]);

  const sortedSheetRows = useMemo(() => {
    if (!sheetSortCol) return reportRows;
    const dir = sheetSortDir === 'asc' ? 1 : -1;
    return [...reportRows].sort((a, b) => {
      const va = String(a.data[sheetSortCol] ?? '');
      const vb = String(b.data[sheetSortCol] ?? '');
      return va.localeCompare(vb, 'id', { numeric: true }) * dir;
    });
  }, [reportRows, sheetSortCol, sheetSortDir]);

  const totalAttendees = useMemo(
    () => reports.reduce((acc, r) => acc + r.attendeesCount, 0),
    [reports]
  );
  const currentMonthPrefix = todayIso().slice(0, 7);
  const thisMonthCount = useMemo(
    () => reports.filter((r) => r.date.startsWith(currentMonthPrefix)).length,
    [reports, currentMonthPrefix]
  );
  const activeKecCount = useMemo(() => {
    const s = new Set<string>();
    reports.forEach((r) => {
      if (r.kecamatan.trim()) s.add(r.kecamatan.trim().toLowerCase());
    });
    return s.size;
  }, [reports]);

  const programNameMap = useMemo(() => {
    const m = new Map<string, string>();
    programs.forEach((p) => m.set(p.id, p.title));
    return m;
  }, [programs]);

  const openCreateModal = () => {
    setEditingDoc(null);
    setForm(makeEmptyForm());
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (doc: ActivityReportDoc) => {
    setEditingDoc(doc);
    setForm({
      title: doc.title,
      category: doc.category,
      date: doc.date,
      kecamatan: doc.kecamatan,
      kodeUpa: doc.kodeUpa,
      location: doc.location,
      attendeesCount: doc.attendeesCount,
      pic: doc.pic,
      summary: doc.summary,
      documentationUrl: doc.documentationUrl,
      status: doc.status,
      programId: doc.programId,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.title.trim().length < 2) {
      setFormError('Nama kegiatan wajib diisi minimal 2 karakter.');
      return;
    }
    if (
      form.documentationUrl.trim() &&
      !/^https?:\/\/.+/i.test(form.documentationUrl.trim())
    ) {
      setFormError('Tautan dokumentasi harus diawali http:// atau https://');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      if (editingDoc) {
        await updateServerReport(editingDoc.id, { ...form });
      } else {
        await createServerReport({ ...form });
      }
      await reloadReports();
      setModalOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan laporan kegiatan.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteServerReport(deleteTarget.id);
      await reloadReports();
      setDeleteTarget(null);
    } catch {
      setDbError('Gagal menghapus laporan kegiatan.');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleExportLogs = (format: 'csv' | 'xlsx' | 'pdf') => {
    if (format === 'pdf') {
      exportDataset(format, {
        filename: 'laporan-kegiatan-cafepintar',
        sheetName: 'Laporan Kegiatan',
        title: 'Laporan Kegiatan Komunitas',
        subtitle: `${sortedLogs.length.toLocaleString('id-ID')} catatan kegiatan`,
        headers: [
          'Tanggal',
          'Nama Kegiatan',
          'Kategori',
          'Kecamatan',
          'Kode UPA',
          'PIC',
          'Hadir',
          'Status',
        ],
        rows: sortedLogs.map((r) => [
          r.date,
          r.title,
          r.category,
          r.kecamatan ? titleCase(r.kecamatan) : '',
          r.kodeUpa,
          r.pic,
          r.attendeesCount,
          r.status,
        ]),
      });
      return;
    }

    exportDataset(format, {
      filename: 'laporan-kegiatan-cafepintar',
      sheetName: 'Laporan Kegiatan',
      title: 'Laporan Kegiatan Komunitas',
      subtitle: `${sortedLogs.length.toLocaleString('id-ID')} catatan kegiatan`,
      headers: [
        'Tanggal',
        'Nama Kegiatan',
        'Kategori',
        'Kecamatan',
        'Kode UPA',
        'Lokasi',
        'Jumlah Peserta',
        'PIC',
        'Status',
        'Program Terkait',
        'Ringkasan Hasil',
        'Tautan Dokumentasi',
      ],
      rows: sortedLogs.map((r) => [
        r.date,
        r.title,
        r.category,
        r.kecamatan,
        r.kodeUpa,
        r.location,
        r.attendeesCount,
        r.pic,
        r.status,
        programNameMap.get(r.programId) ?? '',
        r.summary,
        r.documentationUrl,
      ]),
    });
  };

  const handleExportSheetReport = (format: 'csv' | 'xlsx' | 'pdf') => {
    exportDataset(format, {
      filename: `log-sheet-${reportTabTitle ?? 'report'}`,
      sheetName: reportTabTitle ?? 'Report Sheet',
      title: `Log Tab Google Sheets: ${reportTabTitle ?? 'Report'}`,
      subtitle: `${sortedSheetRows.length.toLocaleString('id-ID')} baris dari spreadsheet sumber`,
      headers: reportHeaders,
      rows: sortedSheetRows.map((row) =>
        reportHeaders.map((h) => row.data[h] ?? '')
      ),
    });
  };

  // Recap table data
  const recapData = useMemo(() => {
    switch (activeRecapTab) {
      case 'kecamatan':
        return buildGroupReport(members, (m) => m.kecamatanPembinaan);
      case 'kelurahan':
        return buildGroupReport(members, (m) => m.kelurahanPembinaan);
      case 'jenjang':
        return buildGroupReport(members, (m) => m.jenjang, JENJANG_ORDER);
      case 'pembina':
        return buildGroupReport(
          members.filter((m) => m.namaPembimbing.trim()),
          (m) => m.namaPembimbing
        );
      case 'amanah':
        return buildGroupReport(
          members.filter((m) => m.hasAmanahAktif),
          (m) => m.amanahStruktur
        );
    }
  }, [members, activeRecapTab]);

  const filteredRecapRows = useMemo(() => {
    const q = recapQuery.trim().toLowerCase();
    if (!q) return recapData;
    return recapData.filter((r) => r.key.toLowerCase().includes(q));
  }, [recapData, recapQuery]);

  const sortedRecapRows = useMemo(() => {
    const dir = recapSortDir === 'asc' ? 1 : -1;
    return [...filteredRecapRows].sort((a, b) => {
      switch (recapSortBy) {
        case 'key':
          return a.key.localeCompare(b.key, 'id') * dir;
        case 'total':
          return (a.total - b.total) * dir;
        case 'perempuan':
          return (a.perempuan - b.perempuan) * dir;
        case 'sudah':
          return (a.sudah - b.sudah) * dir;
        case 'belum':
          return (a.belum - b.belum) * dir;
        case 'aktivasiRate':
          return (a.aktivasiRate - b.aktivasiRate) * dir;
        case 'upaCount':
          return (a.upaCount - b.upaCount) * dir;
        case 'amanahAktif':
          return (a.amanahAktif - b.amanahAktif) * dir;
        case 'avgCompleteness':
          return (a.avgCompleteness - b.avgCompleteness) * dir;
      }
    });
  }, [filteredRecapRows, recapSortBy, recapSortDir]);

  const recapMeta: Record<RecapTab, { label: string; colTitle: string }> = {
    kecamatan: { label: 'Per Kecamatan', colTitle: 'Kecamatan Pembinaan' },
    kelurahan: { label: 'Per Kelurahan', colTitle: 'Kelurahan Pembinaan' },
    jenjang: { label: 'Per Jenjang', colTitle: 'Jenjang' },
    pembina: { label: 'Per Pembina', colTitle: 'Nama Pembimbing / Pembina' },
    amanah: { label: 'Amanah Struktur', colTitle: 'Posisi Amanah' },
  };

  const handleExportRecap = (format: 'csv' | 'xlsx' | 'pdf') => {
    const meta = recapMeta[activeRecapTab];
    exportDataset(format, {
      filename: `rekap-${activeRecapTab}-cafepintar`,
      sheetName: `Rekap ${meta.label}`,
      title: `Rekapitulasi Anggota ${meta.label}`,
      subtitle: `${sortedRecapRows.length.toLocaleString('id-ID')} kelompok`,
      headers: [
        meta.colTitle,
        'Total Anggota',
        'Perempuan',
        'Laki-laki',
        'Sudah Aktivasi',
        'Belum Aktivasi',
        'Rasio Aktivasi (%)',
        'Unit UPA',
        'Amanah Aktif',
        'Rata-rata Kelengkapan (%)',
        'Rata-rata Usia Jenjang',
      ],
      rows: sortedRecapRows.map((r) => [
        activeRecapTab === 'amanah' ? r.key : titleCase(r.key),
        r.total,
        r.perempuan,
        r.lakiLaki,
        r.sudah,
        r.belum,
        r.aktivasiRate,
        r.upaCount,
        r.amanahAktif,
        r.avgCompleteness,
        r.avgUsiaJenjang ?? '',
      ]),
    });
  };

  return (
    <div className="space-y-6 print-full">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl lg:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Laporan Kegiatan
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1 tabular-nums">
            Catatan pelaksanaan kegiatan & rekapitulasi anggota · Sinkron terakhir{' '}
            {lastSyncedAt.toLocaleString('id-ID', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 no-print">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            Cetak
          </button>
          <ExportButtons
            onCsv={() =>
              mode === 'logs' ? handleExportLogs('csv') : handleExportRecap('csv')
            }
            onExcel={() =>
              mode === 'logs' ? handleExportLogs('xlsx') : handleExportRecap('xlsx')
            }
            onPdf={() =>
              mode === 'logs' ? handleExportLogs('pdf') : handleExportRecap('pdf')
            }
          />
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F4C45] hover:bg-[#0c3f39] rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Tambah Laporan
          </button>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="no-print flex items-center gap-1 p-1 bg-zinc-200/70 dark:bg-zinc-800/80 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setMode('logs')}
          className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            mode === 'logs'
              ? 'bg-white dark:bg-[#161B22] text-zinc-900 dark:text-zinc-100 shadow-sm'
              : 'text-zinc-600 dark:text-zinc-400'
          }`}
        >
          Log Laporan Kegiatan ({reports.length})
        </button>
        <button
          type="button"
          onClick={() => setMode('recap')}
          className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            mode === 'recap'
              ? 'bg-white dark:bg-[#161B22] text-zinc-900 dark:text-zinc-100 shadow-sm'
              : 'text-zinc-600 dark:text-zinc-400'
          }`}
        >
          Rekapitulasi Anggota
        </button>
      </div>

      {mode === 'logs' ? (
        <div className="space-y-6">
          {dbError && (
            <div
              role="alert"
              className="px-4 py-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-sm text-amber-900 dark:text-amber-200"
            >
              {dbError}
            </div>
          )}

          {/* KPI Strip */}
          <section className="grid grid-cols-2 lg:grid-cols-4 bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-zinc-200 dark:divide-zinc-800">
            <div className="p-4">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Total Laporan Kegiatan
              </p>
              <p className="font-mono text-2xl font-bold text-zinc-900 dark:text-zinc-50 tabular-nums mt-1">
                {reports.length.toLocaleString('id-ID')}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Kegiatan Bulan Ini
              </p>
              <p className="font-mono text-2xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">
                {thisMonthCount.toLocaleString('id-ID')}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Total Kehadiran Tercatat
              </p>
              <p className="font-mono text-2xl font-bold text-zinc-900 dark:text-zinc-50 tabular-nums mt-1">
                {totalAttendees.toLocaleString('id-ID')}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Kecamatan Melapor
              </p>
              <p className="font-mono text-2xl font-bold text-zinc-900 dark:text-zinc-50 tabular-nums mt-1">
                {activeKecCount} / {stats.uniqueKecamatan}
              </p>
            </div>
          </section>

          {/* Filter Logs */}
          <div className="no-print bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search
                className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Cari kegiatan, kecamatan, kode UPA, lokasi, atau PIC..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
              />
            </div>
            <select
              aria-label="Filter kategori kegiatan"
              value={logCategory}
              onChange={(e) =>
                setLogCategory(e.target.value as 'Semua' | ActivityReportCategory)
              }
              className="px-3 py-2 text-xs bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100"
            >
              <option value="Semua">Semua Kategori</option>
              {REPORT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter status laporan"
              value={logStatus}
              onChange={(e) =>
                setLogStatus(e.target.value as 'Semua' | ActivityReportStatus)
              }
              className="px-3 py-2 text-xs bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100"
            >
              <option value="Semua">Semua Status</option>
              {REPORT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          {/* Reports Table / Cards */}
          {loadingDb ? (
            <div className="h-48 bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl animate-pulse" />
          ) : filteredLogs.length === 0 ? (
            <div className="bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-10 text-center space-y-3">
              <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                {reports.length === 0
                  ? 'Belum ada laporan kegiatan tercatat'
                  : 'Tidak ada laporan kegiatan yang sesuai filter'}
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
                Catat kajian, rapat koordinasi, pelatihan, atau kegiatan sosial lengkap dengan jumlah hadir dan dokumentasi.
              </p>
              {reports.length === 0 && (
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F4C45] hover:bg-[#0c3f39] rounded-lg"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Tambah Laporan Pertama
                </button>
              )}
            </div>
          ) : (
            <div className="bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
              <div className="overflow-x-auto custom-scroll">
                <table className="w-full text-left border-collapse min-w-[880px]">
                  <thead className="bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                    <tr>
                      <th className="py-3 px-5">
                        <SortHeaderButton
                          label="Tanggal"
                          active={logSortBy === 'date'}
                          dir={logSortDir}
                          onClick={() => toggleLogSort('date')}
                        />
                      </th>
                      <th className="py-3 px-3">
                        <SortHeaderButton
                          label="Kegiatan & Ringkasan"
                          active={logSortBy === 'title'}
                          dir={logSortDir}
                          onClick={() => toggleLogSort('title')}
                        />
                      </th>
                      <th className="py-3 px-3">
                        <SortHeaderButton
                          label="Wilayah / UPA"
                          active={logSortBy === 'kecamatan'}
                          dir={logSortDir}
                          onClick={() => toggleLogSort('kecamatan')}
                        />
                      </th>
                      <th className="py-3 px-3">
                        <SortHeaderButton
                          label="PIC"
                          active={logSortBy === 'pic'}
                          dir={logSortDir}
                          onClick={() => toggleLogSort('pic')}
                        />
                      </th>
                      <th className="py-3 px-3 text-right">
                        <SortHeaderButton
                          label="Hadir"
                          align="right"
                          active={logSortBy === 'attendeesCount'}
                          dir={logSortDir}
                          onClick={() => toggleLogSort('attendeesCount')}
                        />
                      </th>
                      <th className="py-3 px-3">
                        <SortHeaderButton
                          label="Status"
                          active={logSortBy === 'status'}
                          dir={logSortDir}
                          onClick={() => toggleLogSort('status')}
                        />
                      </th>
                      <th className="py-3 px-5 text-right no-print">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80 text-sm">
                    {sortedLogs.map((r) => {
                      const locked = r.status === 'Selesai' && !admin;
                      const linkedProgram = programNameMap.get(r.programId);
                      return (
                        <tr
                          key={r.id}
                          className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors"
                        >
                          <td className="py-3 px-5 font-mono text-xs tabular-nums text-zinc-700 dark:text-zinc-300 whitespace-nowrap align-top">
                            {r.date}
                          </td>
                          <td className="py-3 px-3 align-top max-w-[320px]">
                            <p className="font-medium text-zinc-900 dark:text-zinc-100">
                              {r.title}
                            </p>
                            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                              {r.category}
                              {linkedProgram ? ` · Program: ${linkedProgram}` : ''}
                            </p>
                            {r.summary && (
                              <p className="text-xs text-zinc-600 dark:text-zinc-300 mt-1 line-clamp-2">
                                {r.summary}
                              </p>
                            )}
                            {r.documentationUrl && (
                              <a
                                href={r.documentationUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-[#0F4C45] dark:text-emerald-400 hover:underline"
                              >
                                Dokumentasi
                                <ExternalLink className="w-3 h-3" aria-hidden="true" />
                              </a>
                            )}
                          </td>
                          <td className="py-3 px-3 align-top text-xs">
                            <p className="font-medium text-zinc-800 dark:text-zinc-200">
                              {r.kecamatan ? titleCase(r.kecamatan) : '-'}
                            </p>
                            <p className="text-zinc-500 dark:text-zinc-400 font-mono">
                              {r.kodeUpa || r.location || '-'}
                            </p>
                          </td>
                          <td className="py-3 px-3 align-top text-xs text-zinc-700 dark:text-zinc-300">
                            {r.pic || '-'}
                          </td>
                          <td className="py-3 px-3 align-top text-right font-mono text-xs font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                            {r.attendeesCount.toLocaleString('id-ID')}
                          </td>
                          <td className="py-3 px-3 align-top text-xs whitespace-nowrap">
                            <span className={`font-medium ${REPORT_STATUS_COLOR[r.status]}`}>
                              {r.status}
                            </span>
                          </td>
                          <td className="py-3 px-5 align-top text-right whitespace-nowrap no-print">
                            <div className="inline-flex items-center gap-1">
                              {!locked && (
                                <button
                                  type="button"
                                  onClick={() => openEditModal(r)}
                                  className="p-1.5 text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800"
                                  title="Ubah laporan"
                                  aria-label={`Ubah ${r.title}`}
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(r)}
                                className="p-1.5 text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800"
                                title="Hapus laporan"
                                aria-label={`Hapus ${r.title}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Optional live Google Sheet Report tab */}
          {reportTabTitle && reportRows.length > 0 && (
            <section className="bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-bold text-zinc-900 dark:text-zinc-50">
                    Log Tab Google Sheets: {reportTabTitle}
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums mt-0.5">
                    {reportRows.length.toLocaleString('id-ID')} baris kegiatan dari spreadsheet sumber
                  </p>
                </div>
                <ExportButtons
                  compact
                  onCsv={() => handleExportSheetReport('csv')}
                  onExcel={() => handleExportSheetReport('xlsx')}
                  onPdf={() => handleExportSheetReport('pdf')}
                />
              </div>
              <div className="overflow-x-auto custom-scroll">
                <table className="w-full text-left border-collapse text-sm">
                  <thead className="bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    <tr>
                      {reportHeaders.map((h) => (
                        <th key={h} className="py-2.5 px-4 whitespace-nowrap">
                          <SortHeaderButton
                            label={h}
                            active={sheetSortCol === h}
                            dir={sheetSortDir}
                            onClick={() => toggleSheetSort(h)}
                          />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {sortedSheetRows.map((row) => (
                      <tr
                        key={row.rowIndex}
                        className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                      >
                        {reportHeaders.map((h) => (
                          <td
                            key={h}
                            className="py-2.5 px-4 text-zinc-700 dark:text-zinc-300"
                          >
                            {row.data[h] || '-'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Recap Summary Strip */}
          <section className="grid grid-cols-2 lg:grid-cols-4 bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-zinc-200 dark:divide-zinc-800">
            <div className="p-4">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">Total Tercatat</p>
              <p className="font-mono text-xl font-bold text-zinc-900 dark:text-zinc-50 tabular-nums mt-1">
                {stats.total.toLocaleString('id-ID')}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">Rasio Aktivasi</p>
              <p className="font-mono text-xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">
                {stats.aktivasiRate}%
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">Cakupan Wilayah</p>
              <p className="font-mono text-xl font-bold text-zinc-900 dark:text-zinc-50 tabular-nums mt-1">
                {stats.uniqueKecamatan} Kec / {stats.uniqueKelurahan} Kel
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">Kelengkapan Rata-rata</p>
              <p className="font-mono text-xl font-bold text-zinc-900 dark:text-zinc-50 tabular-nums mt-1">
                {stats.avgCompleteness}%
              </p>
            </div>
          </section>

          <div className="no-print flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(recapMeta) as RecapTab[]).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => {
                    setActiveRecapTab(tab);
                    setRecapQuery('');
                  }}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    activeRecapTab === tab
                      ? 'bg-[#0F4C45] text-white dark:bg-emerald-700'
                      : 'bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                  }`}
                >
                  {recapMeta[tab].label}
                </button>
              ))}
            </div>
            <div className="relative w-full md:w-72">
              <Search
                className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={recapQuery}
                onChange={(e) => setRecapQuery(e.target.value)}
                placeholder={`Cari ${recapMeta[activeRecapTab].colTitle.toLowerCase()}...`}
                className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
              />
            </div>
          </div>

          <div className="bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto custom-scroll">
              <table className="w-full text-left border-collapse min-w-[820px]">
                <thead className="bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                  <tr>
                    <th className="py-3 px-5">
                      <SortHeaderButton
                        label={recapMeta[activeRecapTab].colTitle}
                        active={recapSortBy === 'key'}
                        dir={recapSortDir}
                        onClick={() => toggleRecapSort('key')}
                      />
                    </th>
                    <th className="py-3 px-3 text-right">
                      <SortHeaderButton
                        label="Total"
                        align="right"
                        active={recapSortBy === 'total'}
                        dir={recapSortDir}
                        onClick={() => toggleRecapSort('total')}
                      />
                    </th>
                    <th className="py-3 px-3 text-right">
                      <SortHeaderButton
                        label="P / L"
                        align="right"
                        active={recapSortBy === 'perempuan'}
                        dir={recapSortDir}
                        onClick={() => toggleRecapSort('perempuan')}
                      />
                    </th>
                    <th className="py-3 px-3 text-right">
                      <SortHeaderButton
                        label="Sudah"
                        align="right"
                        active={recapSortBy === 'sudah'}
                        dir={recapSortDir}
                        onClick={() => toggleRecapSort('sudah')}
                      />
                    </th>
                    <th className="py-3 px-3 text-right">
                      <SortHeaderButton
                        label="Belum"
                        align="right"
                        active={recapSortBy === 'belum'}
                        dir={recapSortDir}
                        onClick={() => toggleRecapSort('belum')}
                      />
                    </th>
                    <th className="py-3 px-3 text-right">
                      <SortHeaderButton
                        label="Aktivasi"
                        align="right"
                        active={recapSortBy === 'aktivasiRate'}
                        dir={recapSortDir}
                        onClick={() => toggleRecapSort('aktivasiRate')}
                      />
                    </th>
                    <th className="py-3 px-3 text-right">
                      <SortHeaderButton
                        label="UPA"
                        align="right"
                        active={recapSortBy === 'upaCount'}
                        dir={recapSortDir}
                        onClick={() => toggleRecapSort('upaCount')}
                      />
                    </th>
                    <th className="py-3 px-3 text-right">
                      <SortHeaderButton
                        label="Amanah"
                        align="right"
                        active={recapSortBy === 'amanahAktif'}
                        dir={recapSortDir}
                        onClick={() => toggleRecapSort('amanahAktif')}
                      />
                    </th>
                    <th className="py-3 px-5 text-right">
                      <SortHeaderButton
                        label="Kelengkapan"
                        align="right"
                        active={recapSortBy === 'avgCompleteness'}
                        dir={recapSortDir}
                        onClick={() => toggleRecapSort('avgCompleteness')}
                      />
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80 text-sm">
                  {sortedRecapRows.slice(0, 120).map((row) => {
                    const displayKey =
                      activeRecapTab === 'amanah' ? row.key : titleCase(row.key);
                    return (
                      <tr
                        key={row.key}
                        onClick={() =>
                          onOpenDrawer({
                            title: displayKey,
                            subtitle: `Rekap ${recapMeta[activeRecapTab].label}`,
                            members: row.members,
                          })
                        }
                        className="cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors"
                      >
                        <td className="py-2.5 px-5 font-medium text-zinc-900 dark:text-zinc-100 max-w-[260px] truncate">
                          {displayKey}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-xs font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                          {row.total.toLocaleString('id-ID')}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                          {row.perempuan} / {row.lakiLaki}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-emerald-700 dark:text-emerald-400">
                          {row.sudah.toLocaleString('id-ID')}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-zinc-600 dark:text-zinc-400">
                          {row.belum.toLocaleString('id-ID')}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-zinc-800 dark:text-zinc-200">
                          {row.aktivasiRate}%
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-zinc-600 dark:text-zinc-400">
                          {row.upaCount}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-zinc-600 dark:text-zinc-400">
                          {row.amanahAktif}
                        </td>
                        <td className="py-2.5 px-5 text-right font-mono text-xs tabular-nums text-zinc-800 dark:text-zinc-200">
                          {row.avgCompleteness}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modal Tambah / Edit Laporan Kegiatan */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
          <div
            className="absolute inset-0 bg-black/45"
            onClick={() => !saving && setModalOpen(false)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={editingDoc ? 'Ubah Laporan Kegiatan' : 'Tambah Laporan Kegiatan'}
            className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto custom-scroll bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl"
          >
            <div className="sticky top-0 bg-white dark:bg-[#161B22] px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4">
              <h2 className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-50">
                {editingDoc ? 'Ubah Laporan Kegiatan' : 'Tambah Laporan Kegiatan'}
              </h2>
              <button
                type="button"
                disabled={saving}
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 rounded-md"
                aria-label="Tutup form"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4 text-sm">
              {formError && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200"
                >
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Nama Kegiatan *
                </label>
                <input
                  type="text"
                  required
                  maxLength={140}
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="Contoh: Kajian Pekanan & Silaturahmi UPA"
                  className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Kategori
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        category: e.target.value as ActivityReportCategory,
                      })
                    }
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                  >
                    {REPORT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Tanggal *
                  </label>
                  <input
                    type="date"
                    required
                    value={form.date}
                    onChange={(e) => setForm({ ...form, date: e.target.value })}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Status Laporan
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        status: e.target.value as ActivityReportStatus,
                      })
                    }
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                  >
                    {REPORT_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Kecamatan
                  </label>
                  <select
                    value={form.kecamatan}
                    onChange={(e) =>
                      setForm({ ...form, kecamatan: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                  >
                    <option value="">Pilih Kecamatan</option>
                    {kecamatanOptions.map((k) => (
                      <option key={k} value={k}>
                        {titleCase(k)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Kode UPA (opsional)
                  </label>
                  <input
                    type="text"
                    list="upa-code-list"
                    maxLength={80}
                    value={form.kodeUpa}
                    onChange={(e) =>
                      setForm({ ...form, kodeUpa: e.target.value })
                    }
                    placeholder="Ketik kode UPA"
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                  />
                  <datalist id="upa-code-list">
                    {upaCodes.slice(0, 200).map((code) => (
                      <option key={code} value={code} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Jumlah Hadir
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    value={form.attendeesCount}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        attendeesCount: Number(e.target.value) || 0,
                      })
                    }
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Lokasi / Tempat
                  </label>
                  <input
                    type="text"
                    maxLength={160}
                    value={form.location}
                    onChange={(e) =>
                      setForm({ ...form, location: e.target.value })
                    }
                    placeholder="Nama kafe / masjid / gedung"
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Penanggung Jawab / Notulis
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={form.pic}
                    onChange={(e) => setForm({ ...form, pic: e.target.value })}
                    placeholder="Nama PIC kegiatan"
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                  />
                </div>
              </div>

              {programs.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Terkait Program Komunitas (opsional)
                  </label>
                  <select
                    value={form.programId}
                    onChange={(e) =>
                      setForm({ ...form, programId: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                  >
                    <option value="">Tidak ditautkan</option>
                    {programs.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Ringkasan Hasil Kegiatan
                </label>
                <textarea
                  rows={3}
                  maxLength={2000}
                  value={form.summary}
                  onChange={(e) =>
                    setForm({ ...form, summary: e.target.value })
                  }
                  placeholder="Poin bahasan, capaian, kendala, atau tindak lanjut..."
                  className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Tautan Dokumentasi (opsional)
                </label>
                <input
                  type="url"
                  maxLength={500}
                  value={form.documentationUrl}
                  onChange={(e) =>
                    setForm({ ...form, documentationUrl: e.target.value })
                  }
                  placeholder="https://drive.google.com/..."
                  className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                />
              </div>

              <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-xs font-medium text-white bg-[#0F4C45] hover:bg-[#0c3f39] disabled:opacity-60 rounded-lg"
                >
                  {saving
                    ? 'Menyimpan...'
                    : editingDoc
                    ? 'Simpan Perubahan'
                    : 'Simpan Laporan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
          <div
            className="absolute inset-0 bg-black/45"
            onClick={() => !deleting && setDeleteTarget(null)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Konfirmasi hapus laporan"
            className="relative w-full max-w-md bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-4"
          >
            <h2 className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-50">
              Hapus laporan kegiatan ini?
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Laporan <strong>{deleteTarget.title}</strong> ({deleteTarget.date}) akan dihapus permanen.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-lg"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-60 rounded-lg"
              >
                {deleting ? 'Menghapus...' : 'Hapus Permanen'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

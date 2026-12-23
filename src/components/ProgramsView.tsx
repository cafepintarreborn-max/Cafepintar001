import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  X,
  Info,
  Search,
  Users,
  QrCode,
  PlugZap,
  RefreshCw,
} from 'lucide-react';
import type {
  CommunityProgramDoc,
  GenericSheetRow,
  MatrixDrawerState,
  Member,
  ProgramCategory,
  ProgramPriority,
  ProgramStatus,
} from '../types/community';
import {
  JENJANG_ORDER,
  titleCase,
} from '../lib/analytics';
import { exportDataset } from '../lib/exports';
import {
  PROGRAM_CATEGORIES,
  PROGRAM_PRIORITIES,
  PROGRAM_STATUSES,
  type ProgramInput,
} from '../lib/firestoreDb';
import {
  createServerProgram,
  deleteServerProgram,
  fetchProgramsPersistenceStatus,
  listServerPrograms,
  patchServerProgramStatus,
  syncProgramsToSheet,
  updateServerProgram,
} from '../lib/appAuth';
import { ExportButtons } from './ExportButtons';
import { SortHeaderButton } from './SortHeaderButton';
import { ProgramAttendanceModal } from './ProgramAttendanceModal';
import { SheetBridgeModal } from './SheetBridgeModal';

interface ProgramsViewProps {
  userId: string;
  isAdmin?: boolean;
  members: Member[];
  programTabTitle: string | null;
  programHeaders: string[];
  programRows: GenericSheetRow[];
  spreadsheetId?: string;
  onOpenDrawer: (drawer: MatrixDrawerState) => void;
}

const EMPTY_FORM: ProgramInput = {
  title: '',
  category: 'Pembinaan',
  priority: 'Sedang',
  status: 'Rencana',
  description: '',
  targetAudience: '',
  targetJenjangs: [],
  targetMemberIds: [],
  targetMemberNames: [],
  targetCount: 0,
  targetDate: '',
  location: '',
  pic: '',
};

const STATUS_STYLE: Record<ProgramStatus, string> = {
  Rencana: 'text-zinc-700 dark:text-zinc-300',
  Berjalan: 'text-emerald-700 dark:text-emerald-400',
  Selesai: 'text-[#0F4C45] dark:text-emerald-300',
  Ditunda: 'text-amber-700 dark:text-amber-400',
};

const PEMBINA_TARGET_KEY = 'PEMBINA_PEMBIMBING';

function normalizePersonName(name: string): string {
  return name
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .replace(/^[.,-]+|[.,-]+$/g, '');
}

function formatTargetGroups(targetJenjangs: string[]): string {
  const hasPembina = targetJenjangs.includes(PEMBINA_TARGET_KEY);
  const regularJenjangs = targetJenjangs.filter((j) => j !== PEMBINA_TARGET_KEY);
  const parts: string[] = [];
  if (regularJenjangs.length > 0) {
    parts.push(`Jenjang ${regularJenjangs.map(titleCase).join(', ')}`);
  }
  if (hasPembina) {
    parts.push('Pembina/Pembimbing');
  }
  return parts.join(', ');
}

export function ProgramsView({
  userId,
  isAdmin = false,
  members,
  programTabTitle,
  programHeaders,
  programRows,
  spreadsheetId,
  onOpenDrawer,
}: ProgramsViewProps) {
  const [programs, setPrograms] = useState<CommunityProgramDoc[]>([]);
  const [loadingDb, setLoadingDb] = useState(true);
  const [dbError, setDbError] = useState<string | null>(null);

  const [categoryFilter, setCategoryFilter] = useState<'Semua' | ProgramCategory>('Semua');
  const [statusFilter, setStatusFilter] = useState<'Semua' | ProgramStatus>('Semua');
  const [showGuide, setShowGuide] = useState(false);

  // Sheet program tab sorting
  const [sheetSortCol, setSheetSortCol] = useState<string>('');
  const [sheetSortDir, setSheetSortDir] = useState<'asc' | 'desc'>('asc');

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingDoc, setEditingDoc] = useState<CommunityProgramDoc | null>(null);
  const [form, setForm] = useState<ProgramInput>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Participant picker inside modal
  const [memberSearch, setMemberSearch] = useState('');

  // Delete confirm modal
  const [deleteTarget, setDeleteTarget] = useState<CommunityProgramDoc | null>(null);
  const [deleting, setDeleting] = useState(false);

  // QR Attendance modal
  const [attendanceProgram, setAttendanceProgram] =
    useState<CommunityProgramDoc | null>(null);

  // Permanent Google Sheets storage state
  const [sheetConnected, setSheetConnected] = useState<boolean | null>(null);
  const [syncingSheet, setSyncingSheet] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [bridgeOpen, setBridgeOpen] = useState(false);

  const admin = Boolean(isAdmin);

  const handleAttendanceCountChange = useCallback((programId: string, count: number) => {
    setPrograms((prev) => {
      const target = prev.find((p) => p.id === programId);
      if (!target || target.attendanceCount === count) return prev;
      return prev.map((p) =>
        p.id === programId ? { ...p, attendanceCount: count } : p
      );
    });
  }, []);

  const refreshPersistenceStatus = async () => {
    try {
      const st = await fetchProgramsPersistenceStatus();
      setSheetConnected(st.connected);
    } catch {
      // Non-blocking
    }
  };

  const reloadPrograms = async (forceSheet = false) => {
    setLoadingDb(true);
    setDbError(null);
    try {
      const items = await listServerPrograms(forceSheet);
      setPrograms(items);
      await refreshPersistenceStatus();
    } catch (err) {
      setDbError(err instanceof Error ? err.message : 'Gagal memuat program.');
    } finally {
      setLoadingDb(false);
    }
  };

  const handleSyncToSheet = async () => {
    setSyncingSheet(true);
    setSyncNotice(null);
    setDbError(null);
    try {
      const res = await syncProgramsToSheet();
      await reloadPrograms(true);
      setSyncNotice(
        `Tersinkron ke Google Sheets: ${res.syncedPrograms} program & ${res.syncedAttendance} data kehadiran.` +
          (res.warning ? ` (${res.warning})` : '')
      );
      setTimeout(() => setSyncNotice(null), 5000);
    } catch (err) {
      setDbError(
        err instanceof Error ? err.message : 'Gagal menyinkronkan ke Google Sheets.'
      );
    } finally {
      setSyncingSheet(false);
    }
  };

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    setLoadingDb(true);
    setDbError(null);
    void Promise.all([
      listServerPrograms(false),
      fetchProgramsPersistenceStatus().catch(() => null),
    ])
      .then(([items, st]) => {
        if (!cancelled) {
          setPrograms(items);
          if (st) setSheetConnected(st.connected);
          setLoadingDb(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setDbError(err instanceof Error ? err.message : 'Gagal memuat program.');
          setLoadingDb(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  // Unique Pembina/Pembimbing names from Google Sheets and matched member profiles
  const pembinaInfo = useMemo(() => {
    const nameSet = new Set<string>();
    for (const m of members) {
      const normalized = normalizePersonName(m.namaPembimbing || '');
      if (
        normalized &&
        normalized !== '-' &&
        normalized !== 'TIDAK ADA' &&
        normalized !== 'BELUM ADA'
      ) {
        nameSet.add(normalized);
      }
    }
    const matchedIds = new Set<string>();
    for (const m of members) {
      const memberName = normalizePersonName(m.namaLengkap || '');
      if (memberName && nameSet.has(memberName)) {
        matchedIds.add(m.id);
      }
    }
    return {
      uniqueCount: nameSet.size,
      matchedIds,
    };
  }, [members]);

  // Count members per Jenjang + Pembina/Pembimbing from live Google Sheets
  const jenjangCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of members) {
      const j = m.jenjang.trim() || 'BELUM DITETAPKAN';
      map.set(j, (map.get(j) ?? 0) + 1);
    }
    const base = JENJANG_ORDER.filter(
      (j) => map.has(j) || j !== 'BELUM DITETAPKAN'
    ).map((j) => ({
      key: j,
      label: titleCase(j),
      count: map.get(j) ?? 0,
      hint: undefined as string | undefined,
    }));
    base.push({
      key: PEMBINA_TARGET_KEY,
      label: 'Pembina/Pembimbing',
      count: pembinaInfo.matchedIds.size || pembinaInfo.uniqueCount,
      hint:
        pembinaInfo.uniqueCount > 0
          ? `${pembinaInfo.uniqueCount.toLocaleString('id-ID')} nama pembina/pembimbing unik tercatat (${pembinaInfo.matchedIds.size.toLocaleString('id-ID')} cocok dengan profil anggota)`
          : 'Belum ada data nama pembina/pembimbing',
    });
    return base;
  }, [members, pembinaInfo]);

  // Live member lookup for targeted picker
  const matchedMemberOptions = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    const selectedSet = new Set(form.targetMemberIds);
    const pool = q
      ? members.filter(
          (m) =>
            m.namaLengkap.toLowerCase().includes(q) ||
            m.nia.toLowerCase().includes(q) ||
            m.kecamatanPembinaan.toLowerCase().includes(q) ||
            m.kodeUpa.toLowerCase().includes(q)
        )
      : members;
    return pool.filter((m) => !selectedSet.has(m.id)).slice(0, 12);
  }, [members, memberSearch, form.targetMemberIds]);

  const filteredPrograms = useMemo(() => {
    return programs.filter((p) => {
      if (categoryFilter !== 'Semua' && p.category !== categoryFilter)
        return false;
      if (statusFilter !== 'Semua' && p.status !== statusFilter) return false;
      return true;
    });
  }, [programs, categoryFilter, statusFilter]);

  const sortedSheetRows = useMemo(() => {
    if (!sheetSortCol) return programRows;
    return [...programRows].sort((a, b) => {
      const va = a.data[sheetSortCol] ?? '';
      const vb = b.data[sheetSortCol] ?? '';
      const cmp = va.localeCompare(vb, 'id', { numeric: true });
      return sheetSortDir === 'asc' ? cmp : -cmp;
    });
  }, [programRows, sheetSortCol, sheetSortDir]);

  const toggleSheetSort = (col: string) => {
    if (sheetSortCol === col) {
      setSheetSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSheetSortCol(col);
      setSheetSortDir('asc');
    }
  };

  // Compute unique count of targeted members whenever Jenjang, Pembina/Pembimbing, or specific member IDs change
  const computeTargetMatches = (jenjangs: string[], memberIds: string[]) => {
    const includePembina = jenjangs.includes(PEMBINA_TARGET_KEY);
    const jSet = new Set(jenjangs.filter((j) => j !== PEMBINA_TARGET_KEY));
    const idSet = new Set(memberIds);
    return members.filter(
      (m) =>
        (jSet.size > 0 && jSet.has(m.jenjang)) ||
        (includePembina && pembinaInfo.matchedIds.has(m.id)) ||
        idSet.has(m.id)
    );
  };

  const buildAudienceLabel = (jenjangs: string[], memberIds: string[]) => {
    const labelParts: string[] = [];
    const groupText = formatTargetGroups(jenjangs);
    if (groupText) labelParts.push(groupText);
    if (memberIds.length > 0) {
      labelParts.push(`${memberIds.length} peserta pilihan`);
    }
    return labelParts.join(' + ');
  };

  const toggleJenjangInForm = (jenjang: string) => {
    setForm((prev) => {
      const exists = prev.targetJenjangs.includes(jenjang);
      const nextJenjangs = exists
        ? prev.targetJenjangs.filter((j) => j !== jenjang)
        : [...prev.targetJenjangs, jenjang];
      const matches = computeTargetMatches(nextJenjangs, prev.targetMemberIds);
      const countFallback =
        nextJenjangs.includes(PEMBINA_TARGET_KEY) &&
        pembinaInfo.matchedIds.size === 0
          ? matches.length + pembinaInfo.uniqueCount
          : matches.length;
      return {
        ...prev,
        targetJenjangs: nextJenjangs,
        targetAudience: buildAudienceLabel(nextJenjangs, prev.targetMemberIds),
        targetCount: countFallback,
      };
    });
  };

  const addMemberToForm = (member: Member) => {
    setForm((prev) => {
      if (
        prev.targetMemberIds.includes(member.id) ||
        prev.targetMemberIds.length >= 200
      ) {
        return prev;
      }
      const nextIds = [...prev.targetMemberIds, member.id];
      const nextNames = [...prev.targetMemberNames, member.namaLengkap];
      const matches = computeTargetMatches(prev.targetJenjangs, nextIds);
      return {
        ...prev,
        targetMemberIds: nextIds,
        targetMemberNames: nextNames,
        targetAudience: buildAudienceLabel(prev.targetJenjangs, nextIds),
        targetCount: matches.length,
      };
    });
  };

  const removeMemberFromForm = (memberId: string) => {
    setForm((prev) => {
      const idx = prev.targetMemberIds.indexOf(memberId);
      if (idx === -1) return prev;
      const nextIds = prev.targetMemberIds.filter((_, i) => i !== idx);
      const nextNames = prev.targetMemberNames.filter((_, i) => i !== idx);
      const matches = computeTargetMatches(prev.targetJenjangs, nextIds);
      return {
        ...prev,
        targetMemberIds: nextIds,
        targetMemberNames: nextNames,
        targetAudience: buildAudienceLabel(prev.targetJenjangs, nextIds),
        targetCount: matches.length,
      };
    });
  };

  const openCreateModal = () => {
    setEditingDoc(null);
    setForm(EMPTY_FORM);
    setMemberSearch('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (doc: CommunityProgramDoc) => {
    setEditingDoc(doc);
    setForm({
      title: doc.title,
      category: doc.category,
      priority: doc.priority,
      status: doc.status,
      description: doc.description,
      targetAudience: doc.targetAudience,
      targetJenjangs: doc.targetJenjangs ?? [],
      targetMemberIds: doc.targetMemberIds ?? [],
      targetMemberNames: doc.targetMemberNames ?? [],
      targetCount: doc.targetCount,
      targetDate: doc.targetDate,
      location: doc.location,
      pic: doc.pic,
    });
    setMemberSearch('');
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.title.trim().length < 2) {
      setFormError('Nama program wajib diisi minimal 2 karakter.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      if (editingDoc) {
        await updateServerProgram(editingDoc.id, { ...form });
      } else {
        await createServerProgram({ ...form });
      }
      await reloadPrograms();
      setModalOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan program. Periksa koneksi lalu coba lagi.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteServerProgram(deleteTarget.id);
      await reloadPrograms();
      setDeleteTarget(null);
    } catch {
      setDbError('Gagal menghapus program. Pastikan Anda memiliki izin.');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleExportPrograms = (format: 'csv' | 'xlsx' | 'pdf') => {
    const headers = [
      'Nama Program',
      'Kategori',
      'Prioritas',
      'Status',
      'Sasaran Jenjang',
      'Peserta Pilihan',
      'Target Peserta',
      'Tanggal Target',
      'Lokasi',
      'PIC',
      'Deskripsi',
    ];
    const rows = filteredPrograms.map((p) => [
      p.title,
      p.category,
      p.priority,
      p.status,
      p.targetJenjangs?.length
        ? formatTargetGroups(p.targetJenjangs)
        : p.targetAudience || '-',
      p.targetMemberNames?.length
        ? p.targetMemberNames.join(', ')
        : '-',
      p.targetCount,
      p.targetDate,
      p.location,
      p.pic,
      p.description,
    ]);
    exportDataset(format, {
      filename: 'program-komunitas-cafepintar',
      sheetName: 'Program Komunitas',
      title: 'Daftar Program Komunitas Cafepintar',
      subtitle: `Kategori: ${categoryFilter} · Status: ${statusFilter}`,
      headers,
      rows,
    });
  };

  const runningCount = programs.filter((p) => p.status === 'Berjalan').length;
  const doneCount = programs.filter((p) => p.status === 'Selesai').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl lg:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Program Komunitas
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1 tabular-nums">
            {programs.length.toLocaleString('id-ID')} program tersimpan · {runningCount} berjalan · {doneCount} selesai
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {sheetConnected && (
            <button
              type="button"
              disabled={syncingSheet}
              onClick={() => void handleSyncToSheet()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0F4C45] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${syncingSheet ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {syncingSheet ? 'Menyinkronkan...' : 'Sinkron ke Sheet'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowGuide((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <Info className="w-3.5 h-3.5" aria-hidden="true" />
            Info
          </button>
          {programs.length > 0 && (
            <ExportButtons
              onCsv={() => handleExportPrograms('csv')}
              onExcel={() => handleExportPrograms('xlsx')}
              onPdf={() => handleExportPrograms('pdf')}
            />
          )}
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F4C45] hover:bg-[#0c3f39] rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Tambah Program
          </button>
        </div>
      </div>

      {showGuide && (
        <div className="bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 flex items-start justify-between gap-4">
          <div className="space-y-1.5 text-sm text-zinc-600 dark:text-zinc-300">
            <p className="font-semibold text-zinc-900 dark:text-zinc-100">
              Penyimpanan & Sasaran Peserta Program
            </p>
            <p>
              Saat menambah atau mengubah program, Anda bisa memilih satu atau beberapa <strong>Jenjang</strong>, peran <strong>Pembina/Pembimbing</strong>, dan/atau mencari <strong>nama peserta</strong> spesifik langsung dari data Google Sheets. Klik <strong>Lihat Sasaran</strong> pada kartu program untuk menampilkan seluruh peserta yang cocok.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowGuide(false)}
            className="p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
            aria-label="Tutup informasi"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {sheetConnected === false && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-amber-900 dark:text-amber-200 space-y-0.5">
            <p className="font-semibold">
              Penyimpanan Permanen Google Sheets Belum Terhubung
            </p>
            <p>
              Agar daftar Program Komunitas dan Absensi QR peserta tidak hilang saat aplikasi diperbarui, hubungkan ke Google Sheets sumber Anda (otomatis membuat tab <strong>Program Komunitas</strong> &amp; <strong>Absensi Program</strong>).
            </p>
          </div>
          {admin && (
            <button
              type="button"
              onClick={() => setBridgeOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0F4C45] hover:bg-[#0c3f39] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <PlugZap className="w-3.5 h-3.5" aria-hidden="true" />
              Hubungkan Google Sheet
            </button>
          )}
        </div>
      )}

      {syncNotice && (
        <div className="px-4 py-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-xs text-emerald-900 dark:text-emerald-200">
          {syncNotice}
        </div>
      )}

      {dbError && (
        <div
          role="alert"
          className="px-4 py-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-sm text-amber-900 dark:text-amber-200"
        >
          {dbError}
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['Semua', ...PROGRAM_CATEGORIES] as Array<'Semua' | ProgramCategory>).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                categoryFilter === cat
                  ? 'bg-[#0F4C45] text-white dark:bg-emerald-700'
                  : 'bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
        <select
          aria-label="Filter status program"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'Semua' | ProgramStatus)}
          className="px-3 py-1.5 text-xs bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
        >
          <option value="Semua">Semua Status</option>
          {PROGRAM_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {/* Saved Programs from Firestore */}
      <section className="space-y-3">
        <h2 className="font-display text-base font-bold text-zinc-900 dark:text-zinc-50">
          Daftar Program Tersimpan ({filteredPrograms.length})
        </h2>

        {loadingDb ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 animate-pulse">
            {[0, 1].map((i) => (
              <div
                key={i}
                className="h-40 bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl"
              />
            ))}
          </div>
        ) : filteredPrograms.length === 0 ? (
          <div className="bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-8 text-center space-y-3">
            <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
              {programs.length === 0
                ? 'Belum ada program yang ditambahkan'
                : 'Tidak ada program yang sesuai dengan filter'}
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
              Tambahkan program kerja baru lengkap dengan pilihan Jenjang (multi-select) atau nama peserta langsung dari Google Sheets.
            </p>
            {programs.length === 0 && (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F4C45] hover:bg-[#0c3f39] rounded-lg transition-colors"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                Tambah Program Pertama
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredPrograms.map((prog) => {
              const locked = prog.status === 'Selesai' && !admin;
              const matched = computeTargetMatches(
                prog.targetJenjangs ?? [],
                prog.targetMemberIds ?? []
              );
              const hasStructuredTarget =
                (prog.targetJenjangs?.length ?? 0) > 0 ||
                (prog.targetMemberIds?.length ?? 0) > 0;
              return (
                <article
                  key={prog.id}
                  className="bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 flex flex-col"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        {prog.category} · Prioritas {prog.priority} ·{' '}
                        <span className={`font-medium ${STATUS_STYLE[prog.status]}`}>
                          {prog.status}
                        </span>
                      </p>
                      <h3 className="font-display text-base font-bold text-zinc-900 dark:text-zinc-50 mt-1">
                        {prog.title}
                      </h3>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {!locked && (
                        <button
                          type="button"
                          onClick={() => openEditModal(prog)}
                          className="p-1.5 text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800"
                          title="Ubah program"
                          aria-label={`Ubah ${prog.title}`}
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(prog)}
                        className="p-1.5 text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        title="Hapus program"
                        aria-label={`Hapus ${prog.title}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {prog.description && (
                    <p className="text-sm text-zinc-600 dark:text-zinc-300 mt-2.5 leading-relaxed line-clamp-3">
                      {prog.description}
                    </p>
                  )}

                  <div className="mt-4 pt-3 border-t border-zinc-100 dark:border-zinc-800 space-y-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                    <div>
                      <span className="text-zinc-400">Sasaran: </span>
                      <span className="text-zinc-800 dark:text-zinc-200">
                        {prog.targetJenjangs?.length
                          ? formatTargetGroups(prog.targetJenjangs)
                          : ''}
                        {prog.targetJenjangs?.length && prog.targetMemberIds?.length
                          ? ' · '
                          : ''}
                        {prog.targetMemberIds?.length
                          ? `${prog.targetMemberIds.length} peserta dipilih`
                          : ''}
                        {!hasStructuredTarget ? prog.targetAudience || '-' : ''}
                      </span>
                    </div>
                    {prog.targetMemberNames?.length > 0 && (
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        Peserta: {prog.targetMemberNames.slice(0, 4).join(', ')}
                        {prog.targetMemberNames.length > 4
                          ? ` +${prog.targetMemberNames.length - 4} lainnya`
                          : ''}
                      </p>
                    )}
                    <div className="grid grid-cols-2 gap-x-4 gap-y-1 pt-1">
                      <div className="tabular-nums">
                        <span className="text-zinc-400">Target: </span>
                        <span className="text-zinc-800 dark:text-zinc-200 font-mono">
                          {prog.targetCount.toLocaleString('id-ID')} orang
                        </span>
                      </div>
                      <div>
                        <span className="text-zinc-400">PIC: </span>
                        <span className="text-zinc-800 dark:text-zinc-200">
                          {prog.pic || '-'}
                        </span>
                      </div>
                      <div className="col-span-2">
                        <span className="text-zinc-400">Lokasi: </span>
                        <span className="text-zinc-800 dark:text-zinc-200">
                          {prog.location || '-'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 pt-3 border-t border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-3">
                      <span className="text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
                        {prog.targetDate ? `Target ${prog.targetDate}` : 'Belum terjadwal'}
                      </span>
                      {hasStructuredTarget && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenDrawer({
                              title: `Sasaran: ${prog.title}`,
                              subtitle: prog.targetAudience || 'Peserta terpilih',
                              members: matched,
                            })
                          }
                          className="inline-flex items-center gap-1 font-medium text-[#0F4C45] dark:text-emerald-400 hover:underline"
                        >
                          <Users className="w-3.5 h-3.5" aria-hidden="true" />
                          Lihat Sasaran ({matched.length})
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setAttendanceProgram(prog)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-[#0F4C45] hover:bg-[#0c3f39] rounded-md transition-colors whitespace-nowrap"
                        title="Scan QR peserta saat registrasi atau lihat daftar hadir kegiatan"
                      >
                        <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                        Absensi QR
                        {(prog.attendanceCount ?? 0) > 0
                          ? ` (${prog.attendanceCount})`
                          : ''}
                      </button>
                    </div>
                    <select
                      aria-label={`Ubah status ${prog.title}`}
                      disabled={locked}
                      value={prog.status}
                      onChange={(e) => {
                        const nextStatus = e.target.value as ProgramStatus;
                        void patchServerProgramStatus(prog.id, nextStatus).then(
                          () => reloadPrograms()
                        );
                      }}
                      className="px-2 py-1 text-xs bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded text-zinc-800 dark:text-zinc-200 disabled:opacity-60"
                    >
                      {PROGRAM_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Optional live spreadsheet Program tab with sorting & export */}
      {programTabTitle && programRows.length > 0 && (
        <section className="bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-zinc-900 dark:text-zinc-50">
                Data Tab Google Sheets: {programTabTitle}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums mt-0.5">
                {programRows.length.toLocaleString('id-ID')} baris dibaca langsung
              </p>
            </div>
            <ExportButtons
              compact
              onCsv={() =>
                exportDataset('csv', {
                  filename: `tab-${programTabTitle}`,
                  sheetName: programTabTitle,
                  title: `Data Tab ${programTabTitle}`,
                  headers: programHeaders,
                  rows: sortedSheetRows.map((r) =>
                    programHeaders.map((h) => r.data[h] ?? '')
                  ),
                })
              }
              onExcel={() =>
                exportDataset('xlsx', {
                  filename: `tab-${programTabTitle}`,
                  sheetName: programTabTitle,
                  title: `Data Tab ${programTabTitle}`,
                  headers: programHeaders,
                  rows: sortedSheetRows.map((r) =>
                    programHeaders.map((h) => r.data[h] ?? '')
                  ),
                })
              }
              onPdf={() =>
                exportDataset('pdf', {
                  filename: `tab-${programTabTitle}`,
                  sheetName: programTabTitle,
                  title: `Data Tab ${programTabTitle}`,
                  headers: programHeaders,
                  rows: sortedSheetRows.map((r) =>
                    programHeaders.map((h) => r.data[h] ?? '')
                  ),
                })
              }
            />
          </div>
          <div className="overflow-x-auto custom-scroll">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                <tr>
                  {programHeaders.map((h) => (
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
                    {programHeaders.map((h) => (
                      <td
                        key={h}
                        className="py-2.5 px-4 text-zinc-700 dark:text-zinc-300 whitespace-nowrap"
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

      {/* Tambah / Edit Program Modal */}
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
            aria-label={editingDoc ? 'Ubah Program Komunitas' : 'Tambah Program Komunitas'}
            className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto custom-scroll bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl"
          >
            <div className="sticky top-0 z-10 bg-white dark:bg-[#161B22] px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4">
              <h2 className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-50">
                {editingDoc ? 'Ubah Program Komunitas' : 'Tambah Program Komunitas'}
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

            <form onSubmit={handleSubmit} className="p-6 space-y-5 text-sm">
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
                  Nama Program *
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="Contoh: Kelas Literasi Digital UPA Sukajadi"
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
                        category: e.target.value as ProgramCategory,
                      })
                    }
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                  >
                    {PROGRAM_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Prioritas
                  </label>
                  <select
                    value={form.priority}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        priority: e.target.value as ProgramPriority,
                      })
                    }
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                  >
                    {PROGRAM_PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Status
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        status: e.target.value as ProgramStatus,
                      })
                    }
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                  >
                    {PROGRAM_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Sasaran Peserta: Multi-Select Jenjang + Picker Nama Peserta */}
              <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-4">
                <div>
                  <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-1.5">
                    Sasaran Peserta — Pilih Jenjang / Peran (bisa lebih dari satu)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {jenjangCounts.map(({ key, label, count, hint }) => {
                      const active = form.targetJenjangs.includes(key);
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => toggleJenjangInForm(key)}
                          aria-pressed={active}
                          title={hint}
                          className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap tabular-nums ${
                            active
                              ? 'bg-[#0F4C45] text-white border-[#0F4C45] dark:bg-emerald-700 dark:border-emerald-700'
                              : 'bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                          }`}
                        >
                          {label} ({count.toLocaleString('id-ID')})
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-1.5">
                    Sasaran Peserta — Pilih Berdasarkan Nama (opsional, maks. 200)
                  </p>
                  <div className="relative">
                    <Search
                      className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={memberSearch}
                      onChange={(e) => setMemberSearch(e.target.value)}
                      placeholder="Ketik nama, NIA, kecamatan, atau kode UPA untuk memilih peserta..."
                      className="w-full pl-9 pr-3 py-2 text-xs bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                    />
                  </div>

                  {/* Quick selectable search results */}
                  <div className="mt-2 border border-zinc-200 dark:border-zinc-700 rounded-lg max-h-40 overflow-y-auto custom-scroll divide-y divide-zinc-100 dark:divide-zinc-800">
                    {matchedMemberOptions.length === 0 ? (
                      <p className="px-3 py-2.5 text-xs text-zinc-500 dark:text-zinc-400">
                        Tidak ada peserta yang cocok dengan pencarian.
                      </p>
                    ) : (
                      matchedMemberOptions.map((m) => (
                        <button
                          key={`${m.id}-${m.rowIndex}`}
                          type="button"
                          onClick={() => addMemberToForm(m)}
                          className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-xs hover:bg-zinc-50 dark:hover:bg-zinc-800/60 transition-colors"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                              {m.namaLengkap}
                            </p>
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                              {titleCase(m.jenjang)} · {titleCase(m.kecamatanPembinaan)}
                              {m.kodeUpa ? ` · ${m.kodeUpa}` : ''}
                            </p>
                          </div>
                          <span className="text-[11px] font-medium text-[#0F4C45] dark:text-emerald-400 shrink-0">
                            + Pilih
                          </span>
                        </button>
                      ))
                    )}
                  </div>

                  {/* Selected member list */}
                  {form.targetMemberIds.length > 0 && (
                    <div className="mt-2.5">
                      <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400 mb-1.5">
                        <span className="tabular-nums">
                          {form.targetMemberIds.length} peserta dipilih
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setForm((prev) => ({
                              ...prev,
                              targetMemberIds: [],
                              targetMemberNames: [],
                              targetCount: computeTargetMatches(
                                prev.targetJenjangs,
                                []
                              ).length,
                            }))
                          }
                          className="text-rose-600 dark:text-rose-400 hover:underline"
                        >
                          Hapus semua pilihan
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto custom-scroll">
                        {form.targetMemberIds.map((id, idx) => (
                          <span
                            key={id}
                            className="inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-md bg-zinc-100 dark:bg-zinc-800 text-xs text-zinc-800 dark:text-zinc-200"
                          >
                            <span className="truncate max-w-[160px]">
                              {form.targetMemberNames[idx] || id}
                            </span>
                            <button
                              type="button"
                              onClick={() => removeMemberFromForm(id)}
                              className="p-0.5 text-zinc-500 hover:text-rose-600 rounded"
                              aria-label={`Hapus ${form.targetMemberNames[idx] || id}`}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                      Keterangan Sasaran (otomatis / manual)
                    </label>
                    <input
                      type="text"
                      maxLength={200}
                      value={form.targetAudience}
                      onChange={(e) =>
                        setForm({ ...form, targetAudience: e.target.value })
                      }
                      placeholder="Ringkasan sasaran peserta"
                      className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                      Target Jumlah Peserta
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100000}
                      value={form.targetCount}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          targetCount: Number(e.target.value) || 0,
                        })
                      }
                      className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Tanggal Target
                  </label>
                  <input
                    type="date"
                    value={form.targetDate}
                    onChange={(e) =>
                      setForm({ ...form, targetDate: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Lokasi / Wilayah
                  </label>
                  <input
                    type="text"
                    maxLength={160}
                    value={form.location}
                    onChange={(e) =>
                      setForm({ ...form, location: e.target.value })
                    }
                    placeholder="Kecamatan / Aula"
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Penanggung Jawab (PIC)
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={form.pic}
                    onChange={(e) => setForm({ ...form, pic: e.target.value })}
                    placeholder="Nama PIC"
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Deskripsi & Rencana Pelaksanaan
                </label>
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={form.description}
                  onChange={(e) =>
                    setForm({ ...form, description: e.target.value })
                  }
                  placeholder="Tujuan program, bentuk kegiatan, atau indikator keberhasilan..."
                  className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                />
              </div>

              <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-lg transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-xs font-medium text-white bg-[#0F4C45] hover:bg-[#0c3f39] disabled:opacity-60 rounded-lg transition-colors"
                >
                  {saving
                    ? 'Menyimpan...'
                    : editingDoc
                    ? 'Simpan Perubahan'
                    : 'Simpan Program'}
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
            aria-label="Konfirmasi hapus program"
            className="relative w-full max-w-md bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-4"
          >
            <h2 className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-50">
              Hapus program ini?
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Program <strong>{deleteTarget.title}</strong> akan dihapus permanen dari daftar Program Komunitas.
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

      {attendanceProgram && (
        <ProgramAttendanceModal
          open={Boolean(attendanceProgram)}
          onClose={() => setAttendanceProgram(null)}
          program={attendanceProgram}
          allMembers={members}
          targetMembers={computeTargetMatches(
            attendanceProgram.targetJenjangs ?? [],
            attendanceProgram.targetMemberIds ?? []
          )}
          spreadsheetId={spreadsheetId}
          isAdmin={admin}
          onAttendanceCountChange={handleAttendanceCountChange}
        />
      )}
      <SheetBridgeModal
        open={bridgeOpen}
        onClose={() => setBridgeOpen(false)}
        spreadsheetUrl={
          spreadsheetId
            ? `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`
            : undefined
        }
        onSaved={(savedUrl) => {
          setSheetConnected(Boolean(savedUrl));
          if (savedUrl) {
            void handleSyncToSheet();
          }
        }}
      />
    </div>
  );
}

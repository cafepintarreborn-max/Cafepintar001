import { useMemo, useState } from 'react';
import {
  Search,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Table2,
  LayoutGrid,
  Users,
} from 'lucide-react';
import type { MatrixDrawerState, Member } from '../types/community';
import { JENJANG_ORDER, isActivated, titleCase } from '../lib/analytics';
import { exportDataset } from '../lib/exports';
import { ExportButtons } from './ExportButtons';
import { SortHeaderButton } from './SortHeaderButton';

interface PembimbingViewProps {
  members: Member[];
  onOpenDrawer: (drawer: MatrixDrawerState) => void;
}

interface PembimbingRow {
  key: string;
  namaPembimbing: string;
  matchedMember: Member | null;
  upaCodes: string[];
  kecamatan: string;
  kelurahan: string;
  dominantJenjang: string;
  total: number;
  perempuan: number;
  lakiLaki: number;
  sudah: number;
  belum: number;
  aktivasiRate: number;
  avgCompleteness: number;
  members: Member[];
}

type SortKey =
  | 'namaPembimbing'
  | 'total'
  | 'upaCount'
  | 'kecamatan'
  | 'jenjang'
  | 'aktivasiRate'
  | 'avgCompleteness';

function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toUpperCase();
}

function mostFrequent(map: Map<string, number>): string {
  let best = '';
  let max = 0;
  for (const [k, v] of map.entries()) {
    if (v > max) {
      max = v;
      best = k;
    }
  }
  return best;
}

export function PembimbingView({ members, onOpenDrawer }: PembimbingViewProps) {
  const [search, setSearch] = useState('');
  const [filterKecamatan, setFilterKecamatan] = useState('ALL');
  const [filterJenjang, setFilterJenjang] = useState('ALL');
  const [filterBeban, setFilterBeban] = useState<'ALL' | 'RINGAN' | 'IDEAL' | 'TINGGI'>('ALL');
  const [sortKey, setSortKey] = useState<SortKey>('total');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const memberByNormName = useMemo(() => {
    const map = new Map<string, Member>();
    for (const m of members) {
      const k = normalizeName(m.namaLengkap);
      if (k && !map.has(k)) map.set(k, m);
    }
    return map;
  }, [members]);

  const pembimbingRows = useMemo<PembimbingRow[]>(() => {
    const buckets = new Map<string, { displayName: string; list: Member[] }>();
    for (const m of members) {
      const raw = m.namaPembimbing.trim().replace(/\s+/g, ' ');
      if (!raw) continue;
      const key = raw.toUpperCase();
      const existing = buckets.get(key);
      if (existing) {
        existing.list.push(m);
      } else {
        buckets.set(key, { displayName: raw, list: [m] });
      }
    }

    const rows: PembimbingRow[] = [];
    for (const [key, { displayName, list }] of buckets.entries()) {
      let p = 0;
      let l = 0;
      let sudah = 0;
      let compSum = 0;
      const upaSet = new Set<string>();
      const kecFreq = new Map<string, number>();
      const kelFreq = new Map<string, number>();
      const jenjangFreq = new Map<string, number>();

      for (const m of list) {
        if (m.jk === 'P') p++;
        if (m.jk === 'L') l++;
        if (isActivated(m)) sudah++;
        compSum += m.profileCompleteness;
        if (m.kodeUpa.trim()) upaSet.add(m.kodeUpa.trim());
        if (m.kecamatanPembinaan.trim()) {
          const kc = m.kecamatanPembinaan.trim();
          kecFreq.set(kc, (kecFreq.get(kc) ?? 0) + 1);
        }
        if (m.kelurahanPembinaan.trim()) {
          const kl = m.kelurahanPembinaan.trim();
          kelFreq.set(kl, (kelFreq.get(kl) ?? 0) + 1);
        }
        const j = m.jenjang.trim() || 'BELUM DITETAPKAN';
        jenjangFreq.set(j, (jenjangFreq.get(j) ?? 0) + 1);
      }

      const total = list.length;
      rows.push({
        key,
        namaPembimbing: displayName,
        matchedMember: memberByNormName.get(key) ?? null,
        upaCodes: Array.from(upaSet).sort((a, b) => a.localeCompare(b)),
        kecamatan: mostFrequent(kecFreq),
        kelurahan: mostFrequent(kelFreq),
        dominantJenjang: mostFrequent(jenjangFreq),
        total,
        perempuan: p,
        lakiLaki: l,
        sudah,
        belum: total - sudah,
        aktivasiRate: total > 0 ? Math.round((sudah / total) * 1000) / 10 : 0,
        avgCompleteness: total > 0 ? Math.round(compSum / total) : 0,
        members: list,
      });
    }

    rows.sort((a, b) => b.total - a.total || a.namaPembimbing.localeCompare(b.namaPembimbing));
    return rows;
  }, [members, memberByNormName]);

  const unassignedMembers = useMemo(
    () => members.filter((m) => !m.namaPembimbing.trim()),
    [members]
  );

  const assignedCount = members.length - unassignedMembers.length;
  const avgLoad =
    pembimbingRows.length > 0
      ? Math.round((assignedCount / pembimbingRows.length) * 10) / 10
      : 0;
  const multiUpaCount = useMemo(
    () => pembimbingRows.filter((r) => r.upaCodes.length > 1).length,
    [pembimbingRows]
  );

  const kecamatanOptions = useMemo(() => {
    const s = new Set<string>();
    pembimbingRows.forEach((r) => {
      if (r.kecamatan) s.add(r.kecamatan);
    });
    return Array.from(s).sort();
  }, [pembimbingRows]);

  const jenjangOptions = useMemo(() => {
    const s = new Set<string>();
    pembimbingRows.forEach((r) => {
      if (r.dominantJenjang) s.add(r.dominantJenjang);
    });
    return Array.from(s).sort((a, b) => {
      const ia = JENJANG_ORDER.indexOf(a);
      const ib = JENJANG_ORDER.indexOf(b);
      return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
    });
  }, [pembimbingRows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = pembimbingRows.filter((r) => {
      if (filterKecamatan !== 'ALL' && r.kecamatan !== filterKecamatan) return false;
      if (filterJenjang !== 'ALL' && r.dominantJenjang !== filterJenjang) return false;
      if (filterBeban === 'RINGAN' && r.total >= 10) return false;
      if (filterBeban === 'IDEAL' && (r.total < 10 || r.total > 20)) return false;
      if (filterBeban === 'TINGGI' && r.total <= 20) return false;
      if (q) {
        const hit =
          r.namaPembimbing.toLowerCase().includes(q) ||
          r.kecamatan.toLowerCase().includes(q) ||
          r.kelurahan.toLowerCase().includes(q) ||
          r.upaCodes.some((u) => u.toLowerCase().includes(q)) ||
          r.members.some((m) => m.namaLengkap.toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'namaPembimbing') {
        cmp = a.namaPembimbing.localeCompare(b.namaPembimbing);
      } else if (sortKey === 'kecamatan') {
        cmp = a.kecamatan.localeCompare(b.kecamatan);
      } else if (sortKey === 'jenjang') {
        const ia = JENJANG_ORDER.indexOf(a.dominantJenjang);
        const ib = JENJANG_ORDER.indexOf(b.dominantJenjang);
        cmp = (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
      } else if (sortKey === 'upaCount') {
        cmp = a.upaCodes.length - b.upaCodes.length;
      } else if (sortKey === 'total') {
        cmp = a.total - b.total;
      } else if (sortKey === 'aktivasiRate') {
        cmp = a.aktivasiRate - b.aktivasiRate;
      } else if (sortKey === 'avgCompleteness') {
        cmp = a.avgCompleteness - b.avgCompleteness;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return list;
  }, [
    pembimbingRows,
    search,
    filterKecamatan,
    filterJenjang,
    filterBeban,
    sortKey,
    sortDir,
  ]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const slice = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir(key === 'namaPembimbing' || key === 'kecamatan' ? 'asc' : 'desc');
    }
    setPage(1);
  };

  const hasFilters =
    search ||
    filterKecamatan !== 'ALL' ||
    filterJenjang !== 'ALL' ||
    filterBeban !== 'ALL';

  const resetFilters = () => {
    setSearch('');
    setFilterKecamatan('ALL');
    setFilterJenjang('ALL');
    setFilterBeban('ALL');
    setPage(1);
  };

  const handleViewModeChange = (mode: 'table' | 'cards') => {
    setViewMode(mode);
    setPage(1);
    setPageSize(mode === 'cards' ? 24 : 25);
  };

  const handleExport = (format: 'csv' | 'xlsx' | 'pdf') => {
    const headers = [
      'Nama Pembimbing / Pembina',
      'NIA (Jika Terdata)',
      'No HP (Jika Terdata)',
      'Jumlah UPA',
      'Daftar Kode UPA',
      'Kecamatan Utama',
      'Kelurahan Utama',
      'Jenjang Dominan',
      'Total Binaan',
      'P',
      'L',
      'Sudah Aktivasi',
      'Belum Aktivasi',
      'Aktivasi (%)',
      'Kelengkapan Data (%)',
    ];
    const rows = filtered.map((r) => [
      titleCase(r.namaPembimbing),
      r.matchedMember?.nia || '',
      r.matchedMember?.noHp || '',
      r.upaCodes.length,
      r.upaCodes.join(', '),
      titleCase(r.kecamatan),
      titleCase(r.kelurahan),
      titleCase(r.dominantJenjang),
      r.total,
      r.perempuan,
      r.lakiLaki,
      r.sudah,
      r.belum,
      r.aktivasiRate,
      r.avgCompleteness,
    ]);
    exportDataset(format, {
      filename: 'daftar-pembimbing-cafepintar',
      sheetName: 'Daftar Pembimbing',
      title: 'Daftar Pembimbing / Pembina Cafepintar',
      subtitle: `${filtered.length.toLocaleString('id-ID')} pembimbing`,
      headers,
      rows,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl lg:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Daftar Pembimbing
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1 tabular-nums">
            {filtered.length.toLocaleString('id-ID')} dari {pembimbingRows.length.toLocaleString('id-ID')} pembimbing / pembina ·{' '}
            {viewMode === 'table'
              ? 'Klik baris untuk melihat seluruh anggota binaan.'
              : 'Klik kotak untuk melihat daftar lengkap anggota binaan.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="group"
            aria-label="Pilih tampilan daftar pembimbing"
            className="inline-flex items-center p-1 bg-zinc-100 dark:bg-zinc-800/90 border border-zinc-200 dark:border-zinc-700 rounded-lg"
          >
            <button
              type="button"
              onClick={() => handleViewModeChange('table')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'table'
                  ? 'bg-white dark:bg-[#161B22] text-[#0F4C45] dark:text-emerald-400 shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
              aria-pressed={viewMode === 'table'}
            >
              <Table2 className="w-3.5 h-3.5" aria-hidden="true" />
              Tabel
            </button>
            <button
              type="button"
              onClick={() => handleViewModeChange('cards')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'cards'
                  ? 'bg-white dark:bg-[#161B22] text-[#0F4C45] dark:text-emerald-400 shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
              aria-pressed={viewMode === 'cards'}
            >
              <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
              Kotak
            </button>
          </div>
          <ExportButtons
            onCsv={() => handleExport('csv')}
            onExcel={() => handleExport('xlsx')}
            onPdf={() => handleExport('pdf')}
          />
        </div>
      </div>

      {/* KPI Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-zinc-200 dark:divide-zinc-800 overflow-hidden">
        <div className="p-5">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Total Pembimbing
          </p>
          <p className="font-display text-3xl font-bold text-zinc-900 dark:text-zinc-50 tabular-nums mt-2">
            {pembimbingRows.length.toLocaleString('id-ID')}
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums mt-1">
            {multiUpaCount.toLocaleString('id-ID')} mengampu lebih dari 1 UPA
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Anggota Memiliki Pembimbing
          </p>
          <p className="font-display text-3xl font-bold text-zinc-900 dark:text-zinc-50 tabular-nums mt-2">
            {assignedCount.toLocaleString('id-ID')}
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums mt-1">
            {members.length > 0
              ? `${Math.round((assignedCount / members.length) * 1000) / 10}% dari total anggota`
              : '0%'}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Rata-Rata Binaan / Pembimbing
          </p>
          <p className="font-display text-3xl font-bold text-zinc-900 dark:text-zinc-50 tabular-nums mt-2">
            {avgLoad.toLocaleString('id-ID')}
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            Rentang kendali beban pembinaan
          </p>
        </div>

        <button
          type="button"
          disabled={unassignedMembers.length === 0}
          onClick={() =>
            onOpenDrawer({
              title: 'Anggota Belum Memiliki Pembimbing',
              subtitle: 'Daftar tindak lanjut penetapan pembimbing/pembina',
              members: unassignedMembers,
            })
          }
          className="p-5 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/40 disabled:cursor-default transition-colors"
        >
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Belum Ada Pembimbing
          </p>
          <p className="font-display text-3xl font-bold text-amber-700 dark:text-amber-400 tabular-nums mt-2">
            {unassignedMembers.length.toLocaleString('id-ID')}
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            {unassignedMembers.length > 0
              ? 'Klik untuk melihat daftar penempatan'
              : 'Seluruh anggota sudah memiliki pembimbing'}
          </p>
        </button>
      </section>

      {/* Filter Toolbar */}
      <div className="bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 space-y-3">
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
              placeholder="Cari nama pembimbing, kode UPA, wilayah, atau nama anggota binaan..."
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
            aria-label="Filter kecamatan pembimbing"
            value={filterKecamatan}
            onChange={(e) => {
              setFilterKecamatan(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
          >
            <option value="ALL">Semua Kecamatan</option>
            {kecamatanOptions.map((k) => (
              <option key={k} value={k}>
                {titleCase(k)}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter jenjang binaan dominan"
            value={filterJenjang}
            onChange={(e) => {
              setFilterJenjang(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
          >
            <option value="ALL">Semua Jenjang Dominan</option>
            {jenjangOptions.map((j) => (
              <option key={j} value={j}>
                {titleCase(j)}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter beban binaan"
            value={filterBeban}
            onChange={(e) => {
              setFilterBeban(e.target.value as 'ALL' | 'RINGAN' | 'IDEAL' | 'TINGGI');
              setPage(1);
            }}
            className="px-2.5 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
          >
            <option value="ALL">Semua Jumlah Binaan</option>
            <option value="RINGAN">Ringan (&lt; 10 binaan)</option>
            <option value="IDEAL">Sedang (10–20 binaan)</option>
            <option value="TINGGI">Padat (&gt; 20 binaan)</option>
          </select>
        </div>

        {viewMode === 'cards' && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800 text-xs">
            <span className="text-zinc-500 dark:text-zinc-400">Urutkan:</span>
            <select
              aria-label="Urutkan kotak pembimbing"
              value={sortKey}
              onChange={(e) => {
                const next = e.target.value as SortKey;
                setSortKey(next);
                setSortDir(next === 'namaPembimbing' || next === 'kecamatan' ? 'asc' : 'desc');
                setPage(1);
              }}
              className="px-2.5 py-1.5 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
            >
              <option value="total">Jumlah Binaan</option>
              <option value="namaPembimbing">Nama Pembimbing</option>
              <option value="upaCount">Jumlah UPA</option>
              <option value="jenjang">Jenjang Dominan</option>
              <option value="kecamatan">Kecamatan</option>
              <option value="aktivasiRate">Aktivasi</option>
              <option value="avgCompleteness">Kelengkapan Data</option>
            </select>
            <button
              type="button"
              onClick={() => {
                setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                setPage(1);
              }}
              className="px-2.5 py-1.5 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              {sortDir === 'asc' ? 'A–Z / Naik' : 'Z–A / Turun'}
            </button>
          </div>
        )}
      </div>

      {/* Data View (Tabel / Kotak) */}
      <div className="bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
        {viewMode === 'table' ? (
          <div className="overflow-x-auto custom-scroll">
            <table className="w-full text-left border-collapse min-w-[880px]">
              <thead className="bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                <tr>
                  <th className="py-3 px-5">
                    <SortHeaderButton
                      label="Nama Pembimbing"
                      active={sortKey === 'namaPembimbing'}
                      dir={sortDir}
                      onClick={() => toggleSort('namaPembimbing')}
                    />
                  </th>
                  <th className="py-3 px-3">
                    <SortHeaderButton
                      label="Unit UPA"
                      active={sortKey === 'upaCount'}
                      dir={sortDir}
                      onClick={() => toggleSort('upaCount')}
                    />
                  </th>
                  <th className="py-3 px-3">
                    <SortHeaderButton
                      label="Wilayah Utama"
                      active={sortKey === 'kecamatan'}
                      dir={sortDir}
                      onClick={() => toggleSort('kecamatan')}
                    />
                  </th>
                  <th className="py-3 px-3">
                    <SortHeaderButton
                      label="Jenjang Dominan"
                      active={sortKey === 'jenjang'}
                      dir={sortDir}
                      onClick={() => toggleSort('jenjang')}
                    />
                  </th>
                  <th className="py-3 px-3 text-right">
                    <SortHeaderButton
                      label="Binaan"
                      active={sortKey === 'total'}
                      dir={sortDir}
                      align="right"
                      onClick={() => toggleSort('total')}
                    />
                  </th>
                  <th className="py-3 px-3 text-right">
                    <SortHeaderButton
                      label="Aktivasi"
                      active={sortKey === 'aktivasiRate'}
                      dir={sortDir}
                      align="right"
                      onClick={() => toggleSort('aktivasiRate')}
                    />
                  </th>
                  <th className="py-3 px-5 text-right">
                    <SortHeaderButton
                      label="Data"
                      active={sortKey === 'avgCompleteness'}
                      dir={sortDir}
                      align="right"
                      onClick={() => toggleSort('avgCompleteness')}
                    />
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80 text-sm">
                {slice.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="py-12 text-center text-zinc-500 dark:text-zinc-400"
                    >
                      Tidak ada data pembimbing yang cocok dengan filter saat ini.
                    </td>
                  </tr>
                ) : (
                  slice.map((r) => (
                    <tr
                      key={r.key}
                      onClick={() =>
                        onOpenDrawer({
                          title: `Binaan ${titleCase(r.namaPembimbing)}`,
                          subtitle: `${r.upaCodes.length} UPA · ${r.total} anggota binaan`,
                          members: r.members,
                        })
                      }
                      className="cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors"
                    >
                      <td className="py-2.5 px-5">
                        <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate max-w-[230px]">
                          {titleCase(r.namaPembimbing)}
                        </p>
                        {r.matchedMember?.noHp && (
                          <p className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 truncate max-w-[230px]">
                            {r.matchedMember.noHp}
                          </p>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <p className="font-mono text-xs font-semibold text-[#0F4C45] dark:text-emerald-400 tabular-nums">
                          {r.upaCodes.length} UPA
                        </p>
                        <p
                          className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 truncate max-w-[180px]"
                          title={r.upaCodes.join(', ')}
                        >
                          {r.upaCodes.length > 0 ? r.upaCodes.join(', ') : '-'}
                        </p>
                      </td>
                      <td className="py-2.5 px-3">
                        <p className="text-xs font-medium text-zinc-800 dark:text-zinc-200 truncate max-w-[170px]">
                          {titleCase(r.kecamatan)}
                        </p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate max-w-[170px]">
                          {titleCase(r.kelurahan)}
                        </p>
                      </td>
                      <td className="py-2.5 px-3 text-xs text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                        {titleCase(r.dominantJenjang)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                          {r.total}
                        </span>
                        <span className="text-zinc-500 dark:text-zinc-400 ml-1.5">
                          ({r.perempuan}P/{r.lakiLaki}L)
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        <span
                          className={
                            r.sudah > 0
                              ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                              : 'text-zinc-500 dark:text-zinc-400'
                          }
                        >
                          {r.sudah}/{r.total} ({r.aktivasiRate}%)
                        </span>
                      </td>
                      <td className="py-2.5 px-5 text-right font-mono text-xs tabular-nums text-zinc-700 dark:text-zinc-300">
                        {r.avgCompleteness}%
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-4 sm:p-5 bg-zinc-50/50 dark:bg-[#0D1117]/40">
            {slice.length === 0 ? (
              <div className="py-12 text-center text-sm text-zinc-500 dark:text-zinc-400">
                Tidak ada data pembimbing yang cocok dengan filter saat ini.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 items-stretch">
                {slice.map((r) => {
                  const sortedMembers = [...r.members].sort((a, b) =>
                    (a.namaLengkap || '').localeCompare(b.namaLengkap || '')
                  );
                  return (
                    <article
                      key={r.key}
                      onClick={() =>
                        onOpenDrawer({
                          title: `Binaan ${titleCase(r.namaPembimbing)}`,
                          subtitle: `${r.upaCodes.length} UPA · ${r.total} anggota binaan`,
                          members: r.members,
                        })
                      }
                      className="cursor-pointer group flex flex-col bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 hover:border-[#0F4C45] dark:hover:border-emerald-600 rounded-xl overflow-hidden transition-colors"
                    >
                      {/* Header: Jenjang Dominan & Nama Pembimbing */}
                      <div className="px-4 py-3 border-b border-zinc-100 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-900/60">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 truncate">
                              {titleCase(r.dominantJenjang) || 'Tanpa Jenjang'}
                            </p>
                            <h3
                              className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate mt-0.5"
                              title={titleCase(r.namaPembimbing)}
                            >
                              {titleCase(r.namaPembimbing)}
                            </h3>
                          </div>
                          <span className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-zinc-700 dark:text-zinc-300 tabular-nums shrink-0 mt-0.5">
                            <Users className="w-3 h-3 text-zinc-400" aria-hidden="true" />
                            {r.total}
                          </span>
                        </div>
                      </div>

                      {/* Kode UPA */}
                      <div className="px-4 py-2.5 border-b border-zinc-100 dark:border-zinc-800">
                        <p className="text-[10px] font-medium uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                          Unit UPA ({r.upaCodes.length})
                        </p>
                        <p
                          className="font-mono text-xs font-semibold text-[#0F4C45] dark:text-emerald-400 mt-0.5 truncate"
                          title={r.upaCodes.join(', ')}
                        >
                          {r.upaCodes.length > 0 ? r.upaCodes.join(', ') : '-'}
                        </p>
                      </div>

                      {/* Anggota Binaan */}
                      <div className="flex-1 px-4 py-3">
                        <p className="text-[10px] font-medium uppercase tracking-wider text-zinc-400 dark:text-zinc-500 mb-2">
                          Anggota Binaan ({r.total})
                        </p>
                        <ol className="space-y-1.5 max-h-56 overflow-y-auto custom-scroll pr-1">
                          {sortedMembers.map((m, idx) => (
                            <li
                              key={m.id || `${r.key}-${idx}`}
                              className="flex items-start gap-2 text-xs text-zinc-700 dark:text-zinc-300"
                            >
                              <span className="font-mono text-[10px] text-zinc-400 tabular-nums w-4 shrink-0 pt-0.5 text-right">
                                {idx + 1}.
                              </span>
                              <span className="leading-snug break-words min-w-0">
                                {titleCase(m.namaLengkap) || '-'}
                              </span>
                            </li>
                          ))}
                        </ol>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div className="px-5 py-3 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-600 dark:text-zinc-400">
          <div className="flex items-center gap-2 tabular-nums">
            <span>
              Halaman {safePage} dari {totalPages}
            </span>
            <span aria-hidden="true">·</span>
            <select
              aria-label="Jumlah data per halaman pembimbing"
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="px-2 py-1 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded text-zinc-900 dark:text-zinc-100"
            >
              {viewMode === 'cards' ? (
                <>
                  <option value={12}>12 kotak</option>
                  <option value={24}>24 kotak</option>
                  <option value={48}>48 kotak</option>
                  <option value={96}>96 kotak</option>
                </>
              ) : (
                <>
                  <option value={25}>25 baris</option>
                  <option value={50}>50 baris</option>
                  <option value={100}>100 baris</option>
                </>
              )}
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
    </div>
  );
}

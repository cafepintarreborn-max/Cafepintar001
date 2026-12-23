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
import {
  JENJANG_ORDER,
  buildUpaSummaries,
  titleCase,
} from '../lib/analytics';
import { exportDataset } from '../lib/exports';
import { ExportButtons } from './ExportButtons';
import { SortHeaderButton } from './SortHeaderButton';

interface UpaListViewProps {
  members: Member[];
  onOpenDrawer: (drawer: MatrixDrawerState) => void;
}

type SortKey =
  | 'kodeUpa'
  | 'total'
  | 'aktivasiRate'
  | 'avgCompleteness'
  | 'pembina'
  | 'wilayah'
  | 'jenjang';

export function UpaListView({ members, onOpenDrawer }: UpaListViewProps) {
  const [search, setSearch] = useState('');
  const [filterKecamatan, setFilterKecamatan] = useState('ALL');
  const [filterJenjang, setFilterJenjang] = useState('ALL');
  const [filterUkuran, setFilterUkuran] = useState<'ALL' | 'KECIL' | 'IDEAL' | 'PADAT'>('ALL');
  const [filterAktivasi, setFilterAktivasi] = useState<'ALL' | 'ADA' | 'BELUM'>('ALL');
  const [sortKey, setSortKey] = useState<SortKey>('total');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const upaRows = useMemo(() => buildUpaSummaries(members), [members]);
  const unassignedMembers = useMemo(
    () => members.filter((m) => !m.kodeUpa.trim()),
    [members]
  );

  const assignedCount = members.length - unassignedMembers.length;
  const avgSize =
    upaRows.length > 0
      ? Math.round((assignedCount / upaRows.length) * 10) / 10
      : 0;
  const activeUpaCount = useMemo(
    () => upaRows.filter((u) => u.sudah > 0).length,
    [upaRows]
  );

  const kecamatanOptions = useMemo(() => {
    const s = new Set<string>();
    upaRows.forEach((u) => {
      if (u.kecamatan) s.add(u.kecamatan);
    });
    return Array.from(s).sort();
  }, [upaRows]);

  const jenjangOptions = useMemo(() => {
    const s = new Set<string>();
    upaRows.forEach((u) => {
      if (u.dominantJenjang) s.add(u.dominantJenjang);
    });
    return Array.from(s).sort((a, b) => {
      const ia = JENJANG_ORDER.indexOf(a);
      const ib = JENJANG_ORDER.indexOf(b);
      return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
    });
  }, [upaRows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = upaRows.filter((u) => {
      if (filterKecamatan !== 'ALL' && u.kecamatan !== filterKecamatan)
        return false;
      if (filterJenjang !== 'ALL' && u.dominantJenjang !== filterJenjang)
        return false;
      if (filterUkuran === 'KECIL' && u.total >= 5) return false;
      if (filterUkuran === 'IDEAL' && (u.total < 5 || u.total > 12))
        return false;
      if (filterUkuran === 'PADAT' && u.total <= 12) return false;
      if (filterAktivasi === 'ADA' && u.sudah === 0) return false;
      if (filterAktivasi === 'BELUM' && u.sudah > 0) return false;
      if (q) {
        const hit =
          u.kodeUpa.toLowerCase().includes(q) ||
          u.namaPembimbing.toLowerCase().includes(q) ||
          u.pjUpa.toLowerCase().includes(q) ||
          u.kecamatan.toLowerCase().includes(q) ||
          u.kelurahan.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'kodeUpa') cmp = a.kodeUpa.localeCompare(b.kodeUpa);
      else if (sortKey === 'pembina')
        cmp = a.namaPembimbing.localeCompare(b.namaPembimbing);
      else if (sortKey === 'wilayah')
        cmp = a.kecamatan.localeCompare(b.kecamatan);
      else if (sortKey === 'jenjang') {
        const ia = JENJANG_ORDER.indexOf(a.dominantJenjang);
        const ib = JENJANG_ORDER.indexOf(b.dominantJenjang);
        cmp = (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
      } else if (sortKey === 'total') cmp = a.total - b.total;
      else if (sortKey === 'aktivasiRate')
        cmp = a.aktivasiRate - b.aktivasiRate;
      else if (sortKey === 'avgCompleteness')
        cmp = a.avgCompleteness - b.avgCompleteness;
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [
    upaRows,
    search,
    filterKecamatan,
    filterJenjang,
    filterUkuran,
    filterAktivasi,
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
      setSortDir(key === 'kodeUpa' || key === 'pembina' ? 'asc' : 'desc');
    }
    setPage(1);
  };

  const hasFilters =
    search ||
    filterKecamatan !== 'ALL' ||
    filterJenjang !== 'ALL' ||
    filterUkuran !== 'ALL' ||
    filterAktivasi !== 'ALL';

  const resetFilters = () => {
    setSearch('');
    setFilterKecamatan('ALL');
    setFilterJenjang('ALL');
    setFilterUkuran('ALL');
    setFilterAktivasi('ALL');
    setPage(1);
  };

  const handleViewModeChange = (mode: 'table' | 'cards') => {
    setViewMode(mode);
    setPage(1);
    setPageSize(mode === 'cards' ? 24 : 25);
  };

  const handleExport = (format: 'csv' | 'xlsx' | 'pdf') => {
    const headers = [
      'Kode UPA',
      'Nama Pembimbing / Pembina',
      'PJ UPA',
      'Kecamatan',
      'Kelurahan',
      'Total Anggota',
      'P',
      'L',
      'Jenjang Dominan',
      'Sudah',
      'Belum',
      'Aktivasi (%)',
      'Data (%)',
      'Usia Rata2',
    ];
    const rows = filtered.map((u) => [
      u.kodeUpa,
      titleCase(u.namaPembimbing),
      titleCase(u.pjUpa),
      titleCase(u.kecamatan),
      titleCase(u.kelurahan),
      u.total,
      u.perempuan,
      u.lakiLaki,
      titleCase(u.dominantJenjang),
      u.sudah,
      u.belum,
      u.aktivasiRate,
      u.avgCompleteness,
      u.avgUsia ?? '',
    ]);
    exportDataset(format, {
      filename: 'daftar-upa-cafepintar',
      sheetName: 'Daftar UPA',
      title: 'Daftar Unit Pembinaan Anggota (UPA) Cafepintar',
      subtitle: `${filtered.length.toLocaleString('id-ID')} unit UPA`,
      headers,
      rows,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl lg:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Daftar UPA
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1 tabular-nums">
            {filtered.length.toLocaleString('id-ID')} dari {upaRows.length.toLocaleString('id-ID')} unit pembinaan ·{' '}
            {viewMode === 'table'
              ? 'Klik baris untuk melihat anggota di dalamnya.'
              : 'Klik kotak untuk melihat detail lengkap unit UPA.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="group"
            aria-label="Pilih tampilan daftar UPA"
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
            Total Unit UPA
          </p>
          <p className="font-display text-3xl font-bold text-zinc-900 dark:text-zinc-50 tabular-nums mt-2">
            {upaRows.length.toLocaleString('id-ID')}
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums mt-1">
            {activeUpaCount.toLocaleString('id-ID')} unit memiliki anggota aktif
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Anggota Tergabung UPA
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
            Rata-Rata Anggota / UPA
          </p>
          <p className="font-display text-3xl font-bold text-zinc-900 dark:text-zinc-50 tabular-nums mt-2">
            {avgSize.toLocaleString('id-ID')}
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            Kapasitas ideal 5–12 anggota per unit
          </p>
        </div>

        <button
          type="button"
          disabled={unassignedMembers.length === 0}
          onClick={() =>
            onOpenDrawer({
              title: 'Anggota Belum Memiliki Kode UPA',
              subtitle: 'Daftar tindak lanjut penempatan unit pembinaan',
              members: unassignedMembers,
            })
          }
          className="p-5 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/40 disabled:cursor-default transition-colors"
        >
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Belum Punya Kode UPA
          </p>
          <p className="font-display text-3xl font-bold text-amber-700 dark:text-amber-400 tabular-nums mt-2">
            {unassignedMembers.length.toLocaleString('id-ID')}
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            {unassignedMembers.length > 0
              ? 'Klik untuk melihat daftar penempatan'
              : 'Seluruh anggota sudah terdata UPA'}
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
              placeholder="Cari kode UPA, nama pembina, PJ UPA, kecamatan, atau kelurahan..."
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

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
          <select
            aria-label="Filter kecamatan UPA"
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
            aria-label="Filter jenjang dominan"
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
            aria-label="Filter ukuran unit UPA"
            value={filterUkuran}
            onChange={(e) => {
              setFilterUkuran(
                e.target.value as 'ALL' | 'KECIL' | 'IDEAL' | 'PADAT'
              );
              setPage(1);
            }}
            className="px-2.5 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
          >
            <option value="ALL">Semua Ukuran Unit</option>
            <option value="KECIL">Kecil (&lt; 5 anggota)</option>
            <option value="IDEAL">Ideal (5–12 anggota)</option>
            <option value="PADAT">Padat (&gt; 12 anggota)</option>
          </select>

          <select
            aria-label="Filter aktivasi unit UPA"
            value={filterAktivasi}
            onChange={(e) => {
              setFilterAktivasi(e.target.value as 'ALL' | 'ADA' | 'BELUM');
              setPage(1);
            }}
            className="px-2.5 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
          >
            <option value="ALL">Semua Status Aktivasi</option>
            <option value="ADA">Ada Anggota Teraktivasi</option>
            <option value="BELUM">Belum Ada Aktivasi</option>
          </select>
        </div>

        {viewMode === 'cards' && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800 text-xs">
            <span className="text-zinc-500 dark:text-zinc-400">Urutkan:</span>
            <select
              aria-label="Urutkan kotak UPA"
              value={sortKey}
              onChange={(e) => {
                const next = e.target.value as SortKey;
                setSortKey(next);
                setSortDir(next === 'kodeUpa' || next === 'pembina' ? 'asc' : 'desc');
                setPage(1);
              }}
              className="px-2.5 py-1.5 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
            >
              <option value="total">Jumlah Anggota</option>
              <option value="kodeUpa">Kode UPA</option>
              <option value="jenjang">Jenjang Dominan</option>
              <option value="pembina">Pembimbing / Pembina</option>
              <option value="wilayah">Wilayah</option>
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

      {/* UPA Data View (Tabel / Kotak) */}
      <div className="bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
        {viewMode === 'table' ? (
          <div className="overflow-x-auto custom-scroll">
            <table className="w-full text-left border-collapse min-w-[880px]">
              <thead className="bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                <tr>
                  <th className="py-3 px-5">
                    <SortHeaderButton
                      label="Kode UPA"
                      active={sortKey === 'kodeUpa'}
                      dir={sortDir}
                      onClick={() => toggleSort('kodeUpa')}
                    />
                  </th>
                  <th className="py-3 px-3">
                    <SortHeaderButton
                      label="Pembina & PJ UPA"
                      active={sortKey === 'pembina'}
                      dir={sortDir}
                      onClick={() => toggleSort('pembina')}
                    />
                  </th>
                  <th className="py-3 px-3">
                    <SortHeaderButton
                      label="Wilayah Pembinaan"
                      active={sortKey === 'wilayah'}
                      dir={sortDir}
                      onClick={() => toggleSort('wilayah')}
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
                      label="Anggota"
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
                      Tidak ada unit UPA yang cocok dengan filter saat ini.
                    </td>
                  </tr>
                ) : (
                  slice.map((u) => (
                    <tr
                      key={u.kodeUpa}
                      onClick={() =>
                        onOpenDrawer({
                          title: `UPA ${u.kodeUpa}`,
                          subtitle: `Pembina: ${titleCase(u.namaPembimbing)} · ${titleCase(u.kecamatan)}`,
                          members: u.members,
                        })
                      }
                      className="cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors"
                    >
                      <td className="py-2.5 px-5 font-mono text-xs font-semibold text-[#0F4C45] dark:text-emerald-400 whitespace-nowrap">
                        {u.kodeUpa}
                      </td>
                      <td className="py-2.5 px-3">
                        <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate max-w-[200px]">
                          {titleCase(u.namaPembimbing)}
                        </p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate max-w-[200px]">
                          PJ: {titleCase(u.pjUpa)}
                        </p>
                      </td>
                      <td className="py-2.5 px-3">
                        <p className="text-xs font-medium text-zinc-800 dark:text-zinc-200 truncate max-w-[170px]">
                          {titleCase(u.kecamatan)}
                        </p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate max-w-[170px]">
                          {titleCase(u.kelurahan)}
                        </p>
                      </td>
                      <td className="py-2.5 px-3 text-xs text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                        {titleCase(u.dominantJenjang)}
                        <span className="text-zinc-400 ml-1 tabular-nums">
                          · {u.avgUsia !== null ? `~${u.avgUsia} thn` : '-'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                          {u.total}
                        </span>
                        <span className="text-zinc-500 dark:text-zinc-400 ml-1.5">
                          ({u.perempuan}P/{u.lakiLaki}L)
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        <span
                          className={
                            u.sudah > 0
                              ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                              : 'text-zinc-500 dark:text-zinc-400'
                          }
                        >
                          {u.sudah}/{u.total} ({u.aktivasiRate}%)
                        </span>
                      </td>
                      <td className="py-2.5 px-5 text-right font-mono text-xs tabular-nums text-zinc-700 dark:text-zinc-300">
                        {u.avgCompleteness}%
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
                Tidak ada unit UPA yang cocok dengan filter saat ini.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 items-stretch">
                {slice.map((u) => {
                  const sortedMembers = [...u.members].sort((a, b) =>
                    (a.namaLengkap || '').localeCompare(b.namaLengkap || '')
                  );
                  return (
                    <article
                      key={u.kodeUpa}
                      onClick={() =>
                        onOpenDrawer({
                          title: `UPA ${u.kodeUpa}`,
                          subtitle: `Pembina: ${titleCase(u.namaPembimbing)} · ${titleCase(u.kecamatan)}`,
                          members: u.members,
                        })
                      }
                      className="cursor-pointer group flex flex-col bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 hover:border-[#0F4C45] dark:hover:border-emerald-600 rounded-xl overflow-hidden transition-colors"
                    >
                      {/* Top Accent Header: Jenjang & Kode UPA */}
                      <div className="px-4 py-3 border-b border-zinc-100 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-900/60">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 truncate">
                              {titleCase(u.dominantJenjang) || 'Tanpa Jenjang'}
                            </p>
                            <h3 className="font-mono text-sm font-bold text-[#0F4C45] dark:text-emerald-400 tracking-tight truncate mt-0.5">
                              {u.kodeUpa}
                            </h3>
                          </div>
                          <span className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-zinc-700 dark:text-zinc-300 tabular-nums shrink-0 mt-0.5">
                            <Users className="w-3 h-3 text-zinc-400" aria-hidden="true" />
                            {u.total}
                          </span>
                        </div>
                      </div>

                      {/* Pembimbing / Pembina */}
                      <div className="px-4 py-2.5 border-b border-zinc-100 dark:border-zinc-800">
                        <p className="text-[10px] font-medium uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                          Pembimbing / Pembina
                        </p>
                        <p
                          className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 mt-0.5 truncate"
                          title={titleCase(u.namaPembimbing)}
                        >
                          {titleCase(u.namaPembimbing) || '-'}
                        </p>
                      </div>

                      {/* Daftar Anggota dengan Kode UPA sama */}
                      <div className="flex-1 px-4 py-3">
                        <p className="text-[10px] font-medium uppercase tracking-wider text-zinc-400 dark:text-zinc-500 mb-2">
                          Anggota ({u.total})
                        </p>
                        {sortedMembers.length === 0 ? (
                          <p className="text-xs text-zinc-400 italic">
                            Belum ada anggota.
                          </p>
                        ) : (
                          <ol className="space-y-1.5 max-h-56 overflow-y-auto custom-scroll pr-1">
                            {sortedMembers.map((m, idx) => (
                              <li
                                key={m.id || `${u.kodeUpa}-${idx}`}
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
                        )}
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
              aria-label="Jumlah data per halaman UPA"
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

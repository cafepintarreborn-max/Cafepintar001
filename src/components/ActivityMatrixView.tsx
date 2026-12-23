import { useMemo, useState } from 'react';
import type { Member, MatrixDrawerState } from '../types/community';
import {
  AGE_BRACKETS,
  JENJANG_ORDER,
  buildMatrix,
  getAgeBracket,
  isActivated,
  titleCase,
} from '../lib/analytics';
import { exportDataset } from '../lib/exports';
import { ExportButtons } from './ExportButtons';
import { SortHeaderButton } from './SortHeaderButton';

interface ActivityMatrixViewProps {
  members: Member[];
  onOpenDrawer: (drawer: MatrixDrawerState) => void;
}

type MatrixPresetId =
  | 'kec_jenjang'
  | 'kec_aktivasi'
  | 'jenjang_usia'
  | 'jenjang_pendidikan'
  | 'jenjang_penghasilan'
  | 'pernikahan_jenjang'
  | 'pembina_jenjang';

interface MatrixPreset {
  id: MatrixPresetId;
  label: string;
  description: string;
  rowLabel: string;
  colLabel: string;
  rowFn: (m: Member) => string;
  colFn: (m: Member) => string;
  rowOrder?: string[];
  colOrder?: string[];
  maxRows?: number;
  maxCols?: number;
  formatRow?: (v: string) => string;
  formatCol?: (v: string) => string;
}

const PRESETS: MatrixPreset[] = [
  {
    id: 'kec_jenjang',
    label: 'Kecamatan × Jenjang',
    description: 'Sebaran jenjang pembinaan di tiap kecamatan untuk memetakan prioritas program.',
    rowLabel: 'Kecamatan Pembinaan',
    colLabel: 'Jenjang',
    rowFn: (m) => m.kecamatanPembinaan,
    colFn: (m) => m.jenjang,
    colOrder: JENJANG_ORDER,
    formatRow: titleCase,
    formatCol: titleCase,
  },
  {
    id: 'kec_aktivasi',
    label: 'Kecamatan × Aktivasi',
    description: 'Perbandingan anggota yang sudah dan belum teraktivasi di tiap kecamatan.',
    rowLabel: 'Kecamatan Pembinaan',
    colLabel: 'Status Aktivasi',
    rowFn: (m) => m.kecamatanPembinaan,
    colFn: (m) => (isActivated(m) ? 'Sudah' : 'Belum'),
    colOrder: ['Sudah', 'Belum'],
    formatRow: titleCase,
  },
  {
    id: 'jenjang_usia',
    label: 'Jenjang × Usia',
    description: 'Profil generasi anggota di setiap jenjang pembinaan.',
    rowLabel: 'Jenjang',
    colLabel: 'Kelompok Usia',
    rowFn: (m) => m.jenjang,
    colFn: (m) => getAgeBracket(m.usia),
    rowOrder: JENJANG_ORDER,
    colOrder: AGE_BRACKETS,
    formatRow: titleCase,
  },
  {
    id: 'jenjang_pendidikan',
    label: 'Jenjang × Pendidikan',
    description: 'Korelasi tingkat pendidikan dengan jenjang anggota.',
    rowLabel: 'Pendidikan',
    colLabel: 'Jenjang',
    rowFn: (m) => m.pendidikan,
    colFn: (m) => m.jenjang,
    colOrder: JENJANG_ORDER,
    maxRows: 12,
    formatCol: titleCase,
  },
  {
    id: 'jenjang_penghasilan',
    label: 'Jenjang × Penghasilan',
    description: 'Pemetaan kapasitas ekonomi lintas jenjang untuk program kesejahteraan.',
    rowLabel: 'Rentang Penghasilan',
    colLabel: 'Jenjang',
    rowFn: (m) => m.penghasilan,
    colFn: (m) => m.jenjang,
    colOrder: JENJANG_ORDER,
    maxRows: 10,
    formatCol: titleCase,
  },
  {
    id: 'pernikahan_jenjang',
    label: 'Pernikahan × Jenjang',
    description: 'Komposisi status pernikahan pada masing-masing jenjang.',
    rowLabel: 'Status Pernikahan',
    colLabel: 'Jenjang',
    rowFn: (m) => m.pernikahan,
    colFn: (m) => m.jenjang,
    colOrder: JENJANG_ORDER,
    formatCol: titleCase,
  },
  {
    id: 'pembina_jenjang',
    label: 'Pembina × Jenjang (Top 20)',
    description: 'Beban binaan 20 pembimbing/pembina dengan anggota terbanyak.',
    rowLabel: 'Pembimbing / Pembina',
    colLabel: 'Jenjang',
    rowFn: (m) => m.namaPembimbing,
    colFn: (m) => m.jenjang,
    colOrder: JENJANG_ORDER,
    maxRows: 20,
    formatRow: titleCase,
    formatCol: titleCase,
  },
];

export function ActivityMatrixView({
  members,
  onOpenDrawer,
}: ActivityMatrixViewProps) {
  const [presetId, setPresetId] = useState<MatrixPresetId>('kec_jenjang');
  const [displayMode, setDisplayMode] = useState<'count' | 'rowPct'>('count');
  const [filterAktivasi, setFilterAktivasi] = useState<'all' | 'sudah' | 'belum'>('all');
  const [filterJk, setFilterJk] = useState<'all' | 'L' | 'P'>('all');
  const [sortBy, setSortBy] = useState<string>('__total__');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const preset = PRESETS.find((p) => p.id === presetId) ?? PRESETS[0];

  const toggleSort = (key: string) => {
    if (sortBy === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(key);
      setSortDir(key === '__label__' ? 'asc' : 'desc');
    }
  };

  const scopedMembers = useMemo(() => {
    return members.filter((m) => {
      if (filterAktivasi === 'sudah' && !isActivated(m)) return false;
      if (filterAktivasi === 'belum' && isActivated(m)) return false;
      if (filterJk !== 'all' && m.jk !== filterJk) return false;
      return true;
    });
  }, [members, filterAktivasi, filterJk]);

  const matrix = useMemo(
    () =>
      buildMatrix(scopedMembers, preset.rowFn, preset.colFn, {
        rowOrder: preset.rowOrder,
        colOrder: preset.colOrder,
        maxRows: preset.maxRows,
        maxCols: preset.maxCols,
      }),
    [scopedMembers, preset]
  );

  const getCellStyle = (count: number, rowTotal: number) => {
    if (count === 0) return {};
    const ratio =
      displayMode === 'count'
        ? matrix.maxCell > 0
          ? count / matrix.maxCell
          : 0
        : rowTotal > 0
        ? count / rowTotal
        : 0;
    // Soft to strong Forest Teal alpha shading with guaranteed contrast text
    const alpha = Math.min(0.88, Math.max(0.08, ratio * 0.85));
    const textColor = alpha > 0.45 ? '#FFFFFF' : undefined;
    return {
      backgroundColor: `rgba(15, 76, 69, ${alpha.toFixed(2)})`,
      color: textColor,
    };
  };

  const activeSortBy =
    sortBy === '__label__' ||
    sortBy === '__total__' ||
    matrix.colLabels.includes(sortBy)
      ? sortBy
      : '__total__';

  const sortedRowLabels = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...matrix.rowLabels].sort((a, b) => {
      if (activeSortBy === '__label__') {
        const da = preset.formatRow ? preset.formatRow(a) : a;
        const db = preset.formatRow ? preset.formatRow(b) : b;
        return da.localeCompare(db, 'id') * dir;
      }
      if (activeSortBy === '__total__') {
        return ((matrix.rowTotals[a] ?? 0) - (matrix.rowTotals[b] ?? 0)) * dir;
      }
      const ca = matrix.cells[a]?.[activeSortBy]?.length ?? 0;
      const cb = matrix.cells[b]?.[activeSortBy]?.length ?? 0;
      return (ca - cb) * dir;
    });
  }, [matrix, activeSortBy, sortDir, preset]);

  const handleExport = (format: 'csv' | 'xlsx' | 'pdf') => {
    const headers = [
      preset.rowLabel,
      ...matrix.colLabels.map((c) => (preset.formatCol ? preset.formatCol(c) : c)),
      'Total',
    ];
    const rows: Array<Array<string | number>> = sortedRowLabels.map((r) => [
      preset.formatRow ? preset.formatRow(r) : r,
      ...matrix.colLabels.map((c) => matrix.cells[r]?.[c]?.length ?? 0),
      matrix.rowTotals[r] ?? 0,
    ]);
    rows.push([
      'Total Keseluruhan',
      ...matrix.colLabels.map((c) => matrix.colTotals[c] ?? 0),
      matrix.grandTotal,
    ]);
    exportDataset(format, {
      filename: `matriks-${preset.id}-cafepintar`,
      sheetName: preset.label,
      title: `Matriks Aktivitas: ${preset.label}`,
      subtitle: `${scopedMembers.length.toLocaleString('id-ID')} anggota dalam cakupan`,
      headers,
      rows,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl lg:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Matriks Aktivitas Anggota
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            {preset.description} Klik sel mana pun untuk membuka daftar anggota di dalamnya.
          </p>
        </div>
        <ExportButtons
          onCsv={() => handleExport('csv')}
          onExcel={() => handleExport('xlsx')}
          onPdf={() => handleExport('pdf')}
        />
      </div>

      {/* Controls Bar */}
      <div className="bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 space-y-4">
        {/* Preset Selector Tabs */}
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPresetId(p.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                presetId === p.id
                  ? 'bg-[#0F4C45] text-white dark:bg-emerald-700'
                  : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Sub-filters */}
        <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-2 text-zinc-600 dark:text-zinc-400">
              <span>Aktivasi</span>
              <select
                value={filterAktivasi}
                onChange={(e) =>
                  setFilterAktivasi(e.target.value as 'all' | 'sudah' | 'belum')
                }
                className="px-2.5 py-1.5 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-md text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
              >
                <option value="all">Semua</option>
                <option value="sudah">Sudah Aktivasi</option>
                <option value="belum">Belum Aktivasi</option>
              </select>
            </label>

            <label className="flex items-center gap-2 text-zinc-600 dark:text-zinc-400">
              <span>Gender</span>
              <select
                value={filterJk}
                onChange={(e) => setFilterJk(e.target.value as 'all' | 'L' | 'P')}
                className="px-2.5 py-1.5 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-md text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
              >
                <option value="all">Semua</option>
                <option value="P">Perempuan</option>
                <option value="L">Laki-laki</option>
              </select>
            </label>

            <span className="text-zinc-500 dark:text-zinc-400 tabular-nums">
              {scopedMembers.length.toLocaleString('id-ID')} anggota dalam cakupan
            </span>
          </div>

          <div className="flex items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-800 rounded-lg">
            <button
              type="button"
              onClick={() => setDisplayMode('count')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                displayMode === 'count'
                  ? 'bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              Jumlah
            </button>
            <button
              type="button"
              onClick={() => setDisplayMode('rowPct')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                displayMode === 'rowPct'
                  ? 'bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              % Baris
            </button>
          </div>
        </div>
      </div>

      {/* Heatmap Table */}
      <div className="bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto custom-scroll">
          <table className="w-full text-left border-collapse min-w-[640px]">
            <thead className="bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 text-xs font-semibold text-zinc-600 dark:text-zinc-300">
              <tr>
                <th className="py-3 px-4 sticky left-0 z-10 bg-zinc-50 dark:bg-zinc-900 border-r border-zinc-200 dark:border-zinc-800 min-w-[200px]">
                  <SortHeaderButton
                    label={preset.rowLabel}
                    active={activeSortBy === '__label__'}
                    dir={sortDir}
                    onClick={() => toggleSort('__label__')}
                  />
                </th>
                {matrix.colLabels.map((c) => (
                  <th key={c} className="py-3 px-3 text-right whitespace-nowrap">
                    <SortHeaderButton
                      label={preset.formatCol ? preset.formatCol(c) : c}
                      align="right"
                      active={activeSortBy === c}
                      dir={sortDir}
                      onClick={() => toggleSort(c)}
                    />
                  </th>
                ))}
                <th className="py-3 px-4 text-right border-l border-zinc-200 dark:border-zinc-800 whitespace-nowrap">
                  <SortHeaderButton
                    label="Total"
                    align="right"
                    active={activeSortBy === '__total__'}
                    dir={sortDir}
                    onClick={() => toggleSort('__total__')}
                  />
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80 text-sm">
              {sortedRowLabels.map((r) => {
                const rowTotal = matrix.rowTotals[r] ?? 0;
                const displayRow = preset.formatRow ? preset.formatRow(r) : r;
                return (
                  <tr key={r} className="group">
                    <td className="py-2.5 px-4 font-medium text-zinc-900 dark:text-zinc-100 sticky left-0 z-10 bg-white dark:bg-[#161B22] group-hover:bg-zinc-50 dark:group-hover:bg-zinc-800/50 border-r border-zinc-200 dark:border-zinc-800 truncate max-w-[260px]">
                      {displayRow}
                    </td>
                    {matrix.colLabels.map((c) => {
                      const list = matrix.cells[r]?.[c] ?? [];
                      const count = list.length;
                      const pct =
                        rowTotal > 0
                          ? Math.round((count / rowTotal) * 1000) / 10
                          : 0;
                      const displayCol = preset.formatCol
                        ? preset.formatCol(c)
                        : c;

                      return (
                        <td
                          key={c}
                          className="p-1 text-right align-middle"
                        >
                          <button
                            type="button"
                            disabled={count === 0}
                            onClick={() =>
                              onOpenDrawer({
                                title: `${displayRow} · ${displayCol}`,
                                subtitle: preset.label,
                                members: list,
                              })
                            }
                            style={getCellStyle(count, rowTotal)}
                            title={`${displayRow} / ${displayCol}: ${count} anggota (${pct}%)`}
                            className={`w-full px-2.5 py-2 rounded font-mono text-xs tabular-nums transition-opacity ${
                              count === 0
                                ? 'text-zinc-300 dark:text-zinc-700 cursor-default'
                                : 'text-zinc-900 dark:text-zinc-100 hover:opacity-85 cursor-pointer font-medium'
                            }`}
                          >
                            {count === 0
                              ? '—'
                              : displayMode === 'count'
                              ? count.toLocaleString('id-ID')
                              : `${pct}%`}
                          </button>
                        </td>
                      );
                    })}
                    <td className="py-2.5 px-4 text-right font-mono text-xs font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums border-l border-zinc-200 dark:border-zinc-800">
                      {rowTotal.toLocaleString('id-ID')}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="bg-zinc-50 dark:bg-zinc-900 border-t border-zinc-200 dark:border-zinc-800 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
              <tr>
                <td className="py-3 px-4 sticky left-0 z-10 bg-zinc-50 dark:bg-zinc-900 border-r border-zinc-200 dark:border-zinc-800">
                  Total Keseluruhan
                </td>
                {matrix.colLabels.map((c) => (
                  <td
                    key={c}
                    className="py-3 px-3 text-right font-mono tabular-nums"
                  >
                    {(matrix.colTotals[c] ?? 0).toLocaleString('id-ID')}
                  </td>
                ))}
                <td className="py-3 px-4 text-right font-mono tabular-nums border-l border-zinc-200 dark:border-zinc-800">
                  {matrix.grandTotal.toLocaleString('id-ID')}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}

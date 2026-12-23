import { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
} from 'recharts';
import { ArrowRight } from 'lucide-react';
import type { Member, MatrixDrawerState, NavSection } from '../types/community';
import {
  AGE_BRACKETS,
  JENJANG_ORDER,
  computeDataQuality,
  computeDistribution,
  computeOverviewStats,
  getAgeBracket,
  isActivated,
  titleCase,
} from '../lib/analytics';

interface OverviewViewProps {
  members: Member[];
  onNavigate: (section: NavSection) => void;
  onOpenDrawer: (drawer: MatrixDrawerState) => void;
}

const CHART_TEAL = '#0F4C45';
const CHART_SAGE = '#2F7D6F';
const CHART_SLATE = '#64748B';

export function OverviewView({
  members,
  onNavigate,
  onOpenDrawer,
}: OverviewViewProps) {
  const stats = useMemo(() => computeOverviewStats(members), [members]);

  const jenjangData = useMemo(
    () =>
      computeDistribution(members, (m) => m.jenjang, JENJANG_ORDER).map((d) => ({
        name: titleCase(d.label),
        rawKey: d.label,
        jumlah: d.count,
        persen: d.percentage,
      })),
    [members]
  );

  const kecamatanData = useMemo(
    () =>
      computeDistribution(members, (m) => m.kecamatanPembinaan)
        .slice(0, 10)
        .map((d) => ({
          name: titleCase(d.label),
          rawKey: d.label,
          jumlah: d.count,
          persen: d.percentage,
        })),
    [members]
  );

  const ageData = useMemo(
    () =>
      computeDistribution(
        members,
        (m) => getAgeBracket(m.usia),
        AGE_BRACKETS
      ).map((d) => ({
        name: d.label,
        jumlah: d.count,
        persen: d.percentage,
      })),
    [members]
  );

  const qualitySummary = useMemo(
    () => computeDataQuality(members).slice(0, 6),
    [members]
  );

  const pctL = stats.total > 0 ? Math.round((stats.lakiLaki / stats.total) * 1000) / 10 : 0;
  const pctP = stats.total > 0 ? Math.round((stats.perempuan / stats.total) * 1000) / 10 : 0;

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl lg:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Ringkasan Komunitas
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            Statistik langsung dari data induk anggota · {stats.uniqueKecamatan} kecamatan · {stats.uniqueKelurahan} kelurahan
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('matrix')}
          className="inline-flex items-center gap-2 text-sm font-medium text-[#0F4C45] dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
        >
          Buka Matriks Aktivitas
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Primary KPI Strip (Single elevation, no nested boxes) */}
      <section
        aria-label="Indikator utama komunitas"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-zinc-200 dark:divide-zinc-800 overflow-hidden"
      >
        <button
          type="button"
          onClick={() => onNavigate('directory')}
          className="p-5 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0F4C45]"
        >
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Total Anggota Terdata
          </p>
          <p className="font-display text-3xl font-bold text-zinc-900 dark:text-zinc-50 tabular-nums mt-2">
            {stats.total.toLocaleString('id-ID')}
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums mt-1.5">
            P {stats.perempuan.toLocaleString('id-ID')} ({pctP}%) · L {stats.lakiLaki.toLocaleString('id-ID')} ({pctL}%)
          </p>
        </button>

        <button
          type="button"
          onClick={() =>
            onOpenDrawer({
              title: 'Anggota Sudah Aktivasi',
              subtitle: 'Status aktivasi terverifikasi',
              members: members.filter((m) => isActivated(m)),
            })
          }
          className="p-5 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0F4C45]"
        >
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Aktivasi Selesai
          </p>
          <p className="font-display text-3xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-2">
            {stats.aktivasiSudah.toLocaleString('id-ID')}
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums mt-1.5">
            {stats.aktivasiRate}% teraktivasi · {stats.aktivasiBelum.toLocaleString('id-ID')} belum
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('regional')}
          className="p-5 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0F4C45]"
        >
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Unit UPA & Pembina
          </p>
          <p className="font-display text-3xl font-bold text-zinc-900 dark:text-zinc-50 tabular-nums mt-2">
            {stats.uniqueUpa.toLocaleString('id-ID')}
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums mt-1.5">
            {stats.uniquePembina.toLocaleString('id-ID')} pembina · {stats.amanahAktif.toLocaleString('id-ID')} amanah aktif
          </p>
        </button>

        <button
          type="button"
          onClick={() =>
            onOpenDrawer({
              title: 'Profil Perlu Pemutakhiran',
              subtitle: 'Kelengkapan data di bawah 65%',
              members: members.filter((m) => m.profileCompleteness < 65),
            })
          }
          className="p-5 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0F4C45]"
        >
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Rata-Rata Kelengkapan Data
          </p>
          <p className="font-display text-3xl font-bold text-zinc-900 dark:text-zinc-50 tabular-nums mt-2">
            {stats.avgCompleteness}%
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums mt-1.5">
            Rata-rata usia {stats.avgAge ?? '-'} thn · {stats.seniorCount.toLocaleString('id-ID')} Dewasa/Utama
          </p>
        </button>
      </section>

      {/* Main Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Jenjang Distribution */}
        <section className="lg:col-span-5 bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-6">
          <div className="flex items-start justify-between gap-4 mb-5">
            <div>
              <h2 className="font-display text-base font-bold text-zinc-900 dark:text-zinc-50">
                Distribusi Jenjang Pembinaan
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Klik batang untuk melihat daftar anggota pada jenjang tersebut.
              </p>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={jenjangData}
                margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="#E4E4E7"
                  className="dark:opacity-20"
                />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 12, fill: '#71717A' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 12, fill: '#71717A' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(15, 76, 69, 0.06)' }}
                  contentStyle={{
                    backgroundColor: '#18181B',
                    border: 'none',
                    borderRadius: '8px',
                    color: '#FAFAFA',
                    fontSize: '12px',
                  }}
                  formatter={(value: unknown) => [
                    `${Number(value).toLocaleString('id-ID')} anggota`,
                    'Jumlah',
                  ]}
                />
                <Bar
                  dataKey="jumlah"
                  radius={[6, 6, 0, 0]}
                  cursor="pointer"
                  onClick={(entry) => {
                    const key = (entry as unknown as { rawKey?: string }).rawKey;
                    if (!key) return;
                    onOpenDrawer({
                      title: `Jenjang ${titleCase(key)}`,
                      subtitle: 'Daftar anggota berdasarkan jenjang pembinaan',
                      members: members.filter((m) => m.jenjang === key),
                    });
                  }}
                >
                  {jenjangData.map((entry, idx) => (
                    <Cell
                      key={entry.name}
                      fill={
                        idx === 1
                          ? CHART_TEAL
                          : idx === 0 || idx === 2
                          ? CHART_SAGE
                          : CHART_SLATE
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-4 pt-4 border-t border-zinc-100 dark:border-zinc-800 grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
            {jenjangData.map((j) => (
              <div key={j.rawKey}>
                <p className="text-zinc-500 dark:text-zinc-400 truncate">{j.name}</p>
                <p className="font-mono font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums mt-0.5">
                  {j.persen}%
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Top 10 Kecamatan Pembinaan */}
        <section className="lg:col-span-7 bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-6">
          <div className="flex items-start justify-between gap-4 mb-5">
            <div>
              <h2 className="font-display text-base font-bold text-zinc-900 dark:text-zinc-50">
                10 Kecamatan Pembinaan Terbesar
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Sebaran geografis anggota di seluruh wilayah binaan aktif.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-medium text-[#0F4C45] dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
            >
              Lihat semua {stats.uniqueKecamatan}
            </button>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={kecamatanData}
                layout="vertical"
                margin={{ top: 0, right: 20, left: 20, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  horizontal={false}
                  stroke="#E4E4E7"
                  className="dark:opacity-20"
                />
                <XAxis
                  type="number"
                  tick={{ fontSize: 12, fill: '#71717A' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  dataKey="name"
                  type="category"
                  width={120}
                  tick={{ fontSize: 12, fill: '#52525B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(15, 76, 69, 0.06)' }}
                  contentStyle={{
                    backgroundColor: '#18181B',
                    border: 'none',
                    borderRadius: '8px',
                    color: '#FAFAFA',
                    fontSize: '12px',
                  }}
                  formatter={(value: unknown) => [
                    `${Number(value).toLocaleString('id-ID')} anggota`,
                    'Jumlah',
                  ]}
                />
                <Bar
                  dataKey="jumlah"
                  fill={CHART_TEAL}
                  radius={[0, 6, 6, 0]}
                  cursor="pointer"
                  onClick={(entry) => {
                    const key = (entry as unknown as { rawKey?: string }).rawKey;
                    if (!key) return;
                    onOpenDrawer({
                      title: `Kecamatan ${titleCase(key)}`,
                      subtitle: 'Anggota pada wilayah pembinaan terpilih',
                      members: members.filter(
                        (m) => m.kecamatanPembinaan === key
                      ),
                    });
                  }}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Bottom 2-Column Analytical Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Demografi Kelompok Usia */}
        <section className="lg:col-span-6 bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-6">
          <h2 className="font-display text-base font-bold text-zinc-900 dark:text-zinc-50">
            Kelompok Usia Anggota
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 mb-5">
            Komposisi generasi untuk penyesuaian format kegiatan.
          </p>
          <div className="space-y-3.5">
            {ageData.map((a) => (
              <div key={a.name}>
                <div className="flex items-baseline justify-between text-xs mb-1">
                  <span className="font-medium text-zinc-700 dark:text-zinc-300">
                    {a.name}
                  </span>
                  <span className="font-mono text-zinc-600 dark:text-zinc-400 tabular-nums">
                    {a.jumlah.toLocaleString('id-ID')} · {a.persen}%
                  </span>
                </div>
                <div className="h-2 w-full bg-zinc-100 dark:bg-zinc-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#0F4C45] dark:bg-emerald-600 rounded-full"
                    style={{ width: `${Math.min(100, a.persen)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Prioritas Kelengkapan Data */}
        <section className="lg:col-span-6 bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-6">
          <div className="flex items-start justify-between gap-2 mb-5">
            <div>
              <h2 className="font-display text-base font-bold text-zinc-900 dark:text-zinc-50">
                Audit Kelengkapan Data
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Klik baris untuk melihat anggota yang belum mengisi.
              </p>
            </div>
          </div>
          <div className="space-y-3">
            {qualitySummary.map((q) => (
              <button
                key={q.field}
                type="button"
                onClick={() =>
                  onOpenDrawer({
                    title: `Belum Mengisi: ${q.field}`,
                    subtitle: 'Daftar tindak lanjut pemutakhiran data anggota',
                    members: q.missingMembers,
                  })
                }
                className="w-full text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C45] rounded"
              >
                <div className="flex items-baseline justify-between text-xs mb-1">
                  <span className="font-medium text-zinc-700 dark:text-zinc-300 group-hover:text-[#0F4C45] dark:group-hover:text-emerald-400 transition-colors truncate pr-2">
                    {q.field}
                  </span>
                  <span className="font-mono text-zinc-600 dark:text-zinc-400 tabular-nums shrink-0">
                    {q.rate}%
                  </span>
                </div>
                <div className="h-2 w-full bg-zinc-100 dark:bg-zinc-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      q.rate >= 80
                        ? 'bg-emerald-600'
                        : q.rate >= 40
                        ? 'bg-amber-500'
                        : 'bg-rose-500'
                    }`}
                    style={{ width: `${Math.min(100, q.rate)}%` }}
                  />
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

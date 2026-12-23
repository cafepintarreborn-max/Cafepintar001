import { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import type { MatrixDrawerState, Member } from '../types/community';
import {
  buildGroupReport,
  computeDataQuality,
  titleCase,
} from '../lib/analytics';

interface RegionalViewProps {
  members: Member[];
  onOpenDrawer: (drawer: MatrixDrawerState) => void;
}

export function RegionalView({
  members,
  onOpenDrawer,
}: RegionalViewProps) {

  const pembinaTop = useMemo(
    () =>
      buildGroupReport(
        members.filter((m) => m.namaPembimbing.trim()),
        (m) => m.namaPembimbing
      ).slice(0, 12),
    [members]
  );

  const pembinaChartData = useMemo(
    () =>
      pembinaTop.map((p) => ({
        name: titleCase(p.key).length > 18 ? `${titleCase(p.key).slice(0, 18)}…` : titleCase(p.key),
        fullKey: p.key,
        binaan: p.total,
      })),
    [pembinaTop]
  );

  const dataQuality = useMemo(() => computeDataQuality(members), [members]);

  const kelurahanTop = useMemo(
    () => buildGroupReport(members, (m) => m.kelurahanPembinaan).slice(0, 15),
    [members]
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl lg:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
          Wilayah, Pembina & Engagement
        </h1>
        <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
          Analisis beban binaan, kepadatan kelurahan, dan audit kelengkapan data.
        </p>
      </div>

      {/* Pembina Chart + Top Kelurahan */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-6">
          <h2 className="font-display text-base font-bold text-zinc-900 dark:text-zinc-50">
            12 Pembina dengan Anggota Binaan Terbanyak
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 mb-5">
            Membantu evaluasi rentang kendali pembinaan dan pemerataan kelompok UPA.
          </p>
          <div className="h-80 w-full">
            {pembinaChartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-zinc-500 dark:text-zinc-400 text-center px-4">
                Belum ada data Pembimbing / Pembina yang tercatat pada sumber Google Sheets.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={pembinaChartData}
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
                    width={135}
                    tick={{ fontSize: 11, fill: '#52525B' }}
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
                      `${Number(value).toLocaleString('id-ID')} anggota binaan`,
                      'Jumlah',
                    ]}
                  />
                  <Bar
                    dataKey="binaan"
                    fill="#0F4C45"
                    radius={[0, 6, 6, 0]}
                    cursor="pointer"
                    onClick={(entry) => {
                      const key = (entry as unknown as { fullKey?: string }).fullKey;
                      if (!key) return;
                      onOpenDrawer({
                        title: `Binaan ${titleCase(key)}`,
                        subtitle: 'Daftar anggota berdasarkan pembimbing/pembina',
                        members: members.filter((m) => m.namaPembimbing === key),
                      });
                    }}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        <section className="lg:col-span-5 bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 flex flex-col">
          <h2 className="font-display text-base font-bold text-zinc-900 dark:text-zinc-50">
            15 Kelurahan Pembinaan Terpadat
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 mb-4">
            Lokasi strategis untuk titik temu dan kegiatan tatap muka komunitas.
          </p>
          <div className="overflow-y-auto max-h-80 custom-scroll divide-y divide-zinc-100 dark:divide-zinc-800/80">
            {kelurahanTop.map((k, idx) => (
              <button
                key={k.key}
                type="button"
                onClick={() =>
                  onOpenDrawer({
                    title: `Kelurahan ${titleCase(k.key)}`,
                    subtitle: 'Anggota pada kelurahan pembinaan',
                    members: k.members,
                  })
                }
                className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/40 px-1 -mx-1 rounded transition-colors"
              >
                <div className="min-w-0 flex items-baseline gap-2.5">
                  <span className="font-mono text-xs text-zinc-400 tabular-nums w-5 shrink-0">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                      {titleCase(k.key)}
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                      {k.upaCount} UPA · {k.aktivasiRate}% aktivasi
                    </p>
                  </div>
                </div>
                <span className="font-mono text-xs font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums shrink-0">
                  {k.total.toLocaleString('id-ID')}
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>

      {/* Audit Kualitas Data Lengkap */}
      <section className="bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-6">
        <h2 className="font-display text-base font-bold text-zinc-900 dark:text-zinc-50">
          Audit Kelengkapan Atribut Profil (10 Kolom Kunci)
        </h2>
        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 mb-5">
          Klik kolom mana pun untuk membuka daftar anggota yang datanya belum terisi.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
          {dataQuality.map((q) => (
            <button
              key={q.field}
              type="button"
              onClick={() =>
                onOpenDrawer({
                  title: `Belum Mengisi: ${q.field}`,
                  subtitle: `${q.missing.toLocaleString('id-ID')} anggota perlu dilengkapi`,
                  members: q.missingMembers,
                })
              }
              className="text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C45] rounded"
            >
              <div className="flex items-baseline justify-between gap-2 text-xs mb-1.5">
                <span className="font-medium text-zinc-800 dark:text-zinc-200 group-hover:text-[#0F4C45] dark:group-hover:text-emerald-400">
                  {q.field}
                </span>
                <span className="font-mono text-zinc-600 dark:text-zinc-400 tabular-nums">
                  {q.filled.toLocaleString('id-ID')} / {q.total.toLocaleString('id-ID')} · {q.rate}%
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
  );
}

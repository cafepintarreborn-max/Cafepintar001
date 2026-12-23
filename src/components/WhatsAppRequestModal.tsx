import { useMemo, useState } from 'react';
import {
  X,
  MessageCircle,
  Check,
  Copy,
  Search,
  ExternalLink,
  AlertCircle,
  RotateCcw,
} from 'lucide-react';
import type { Member } from '../types/community';
import { JENJANG_ORDER, titleCase } from '../lib/analytics';
import { getSavedAppsScriptUrl } from '../lib/appsScriptBridge';
import { getMemberKey } from '../lib/firestoreDb';
import {
  buildMemberWaMessage,
  buildWaTemplateFromOptions,
  buildWaUrl,
  getSavedUpdateLinkTemplate,
  getSavedWaFieldOptions,
  getSavedWaTemplate,
  loadWaSentLog,
  normalizeIndonesianPhone,
  removeWaSentEntry,
  saveWaFieldOptions,
  saveWaSentEntry,
  saveWaTemplate,
  type WaFieldOptions,
  type WaSentMap,
} from '../lib/whatsapp';

interface WhatsAppRequestPanelProps {
  members: Member[];
  privacyMask: boolean;
  spreadsheetId?: string;
  standalone?: boolean;
  customLinkTemplate?: string;
  bridgeUrl?: string;
}

function norm(s: string): string {
  return s.trim().toUpperCase();
}

export function WhatsAppRequestPanel({
  members,
  privacyMask,
  spreadsheetId,
  standalone = false,
  customLinkTemplate: customLinkTemplateProp,
  bridgeUrl: bridgeUrlProp,
}: WhatsAppRequestPanelProps) {
  const [fieldOpts, setFieldOpts] = useState<WaFieldOptions>(() =>
    getSavedWaFieldOptions()
  );
  const [template, setTemplate] = useState<string>(() =>
    getSavedWaTemplate(getSavedWaFieldOptions())
  );
  const [search, setSearch] = useState('');
  const [onlyUnsent, setOnlyUnsent] = useState(false);
  const [filterKabKota, setFilterKabKota] = useState('ALL');
  const [filterKecamatan, setFilterKecamatan] = useState('ALL');
  const [filterKelurahan, setFilterKelurahan] = useState('ALL');
  const [filterJenjang, setFilterJenjang] = useState('ALL');
  const [filterUpdateStatus, setFilterUpdateStatus] = useState<
    'ALL' | 'BELUM_UPDATE' | 'SUDAH_UPDATE'
  >('ALL');
  const [sentLog, setSentLog] = useState<WaSentMap>(() => loadWaSentLog());
  const [copiedTemplate, setCopiedTemplate] = useState(false);
  const customLinkTemplate =
    customLinkTemplateProp ?? getSavedUpdateLinkTemplate();
  const bridgeUrl = bridgeUrlProp ?? getSavedAppsScriptUrl();

  const handleTemplateChange = (value: string) => {
    setTemplate(value);
    saveWaTemplate(value);
  };

  const toggleField = (key: keyof WaFieldOptions) => {
    const next = { ...fieldOpts, [key]: !fieldOpts[key] };
    setFieldOpts(next);
    saveWaFieldOptions(next);
    const nextTemplate = buildWaTemplateFromOptions(next);
    setTemplate(nextTemplate);
    saveWaTemplate(nextTemplate);
  };

  const kabKotaOptions = useMemo(() => {
    const map = new Map<string, string>();
    members.forEach((m) => {
      const val = (m.kabKotaTinggal || m.kabKotaPembinaan).trim();
      if (val && !map.has(norm(val))) map.set(norm(val), val);
    });
    return Array.from(map.entries())
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [members]);

  const kecamatanOptions = useMemo(() => {
    const map = new Map<string, string>();
    members.forEach((m) => {
      const kab = (m.kabKotaTinggal || m.kabKotaPembinaan).trim();
      if (filterKabKota !== 'ALL' && norm(kab) !== filterKabKota) return;
      const val = (m.kecamatanTinggal || m.kecamatanPembinaan).trim();
      if (val && !map.has(norm(val))) map.set(norm(val), val);
    });
    return Array.from(map.entries())
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [members, filterKabKota]);

  const kelurahanOptions = useMemo(() => {
    const map = new Map<string, string>();
    members.forEach((m) => {
      const kab = (m.kabKotaTinggal || m.kabKotaPembinaan).trim();
      const kec = (m.kecamatanTinggal || m.kecamatanPembinaan).trim();
      if (filterKabKota !== 'ALL' && norm(kab) !== filterKabKota) return;
      if (filterKecamatan !== 'ALL' && norm(kec) !== filterKecamatan) return;
      const val = (m.kelurahanTinggal || m.kelurahanPembinaan).trim();
      if (val && !map.has(norm(val))) map.set(norm(val), val);
    });
    return Array.from(map.entries())
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [members, filterKabKota, filterKecamatan]);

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

  const withPhoneStats = useMemo(() => {
    let valid = 0;
    let invalid = 0;
    let sent = 0;
    for (const m of members) {
      if (normalizeIndonesianPhone(m.noHp)) valid++;
      else invalid++;
      if (sentLog[getMemberKey(m)]) sent++;
    }
    return { valid, invalid, sent };
  }, [members, sentLog]);

  const queueMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      if (!normalizeIndonesianPhone(m.noHp)) return false;
      const key = getMemberKey(m);
      if (onlyUnsent && sentLog[key]) return false;

      if (standalone) {
        const kab = (m.kabKotaTinggal || m.kabKotaPembinaan).trim();
        const kec = (m.kecamatanTinggal || m.kecamatanPembinaan).trim();
        const kel = (m.kelurahanTinggal || m.kelurahanPembinaan).trim();
        if (filterKabKota !== 'ALL' && norm(kab) !== filterKabKota) return false;
        if (filterKecamatan !== 'ALL' && norm(kec) !== filterKecamatan) return false;
        if (filterKelurahan !== 'ALL' && norm(kel) !== filterKelurahan) return false;
        if (filterJenjang !== 'ALL' && m.jenjang !== filterJenjang) return false;
        if (filterUpdateStatus === 'BELUM_UPDATE' && m.hasLocalUpdate) return false;
        if (filterUpdateStatus === 'SUDAH_UPDATE' && !m.hasLocalUpdate) return false;
      }

      if (q) {
        return (
          m.namaLengkap.toLowerCase().includes(q) ||
          m.nia.toLowerCase().includes(q) ||
          m.kecamatanTinggal.toLowerCase().includes(q) ||
          m.kecamatanPembinaan.toLowerCase().includes(q) ||
          m.kelurahanTinggal.toLowerCase().includes(q) ||
          m.kelurahanPembinaan.toLowerCase().includes(q) ||
          m.noHp.includes(q)
        );
      }
      return true;
    });
  }, [
    members,
    search,
    onlyUnsent,
    sentLog,
    standalone,
    filterKabKota,
    filterKecamatan,
    filterKelurahan,
    filterJenjang,
    filterUpdateStatus,
  ]);

  const handleMarkSent = (key: string) => {
    setSentLog(saveWaSentEntry(key));
  };

  const handleToggleSent = (key: string) => {
    if (sentLog[key]) setSentLog(removeWaSentEntry(key));
    else setSentLog(saveWaSentEntry(key));
  };

  const handleCopyTemplate = async () => {
    try {
      await navigator.clipboard.writeText(template);
      setCopiedTemplate(true);
      setTimeout(() => setCopiedTemplate(false), 1600);
    } catch {
      // Ignore
    }
  };

  const hasStandaloneFilters =
    filterKabKota !== 'ALL' ||
    filterKecamatan !== 'ALL' ||
    filterKelurahan !== 'ALL' ||
    filterJenjang !== 'ALL' ||
    filterUpdateStatus !== 'ALL' ||
    Boolean(search.trim()) ||
    onlyUnsent;

  const resetStandaloneFilters = () => {
    setFilterKabKota('ALL');
    setFilterKecamatan('ALL');
    setFilterKelurahan('ALL');
    setFilterJenjang('ALL');
    setFilterUpdateStatus('ALL');
    setSearch('');
    setOnlyUnsent(false);
  };

  const previewMember = queueMembers[0] ?? members[0] ?? null;
  const maxVisibleRows = standalone ? 250 : 150;

  return (
    <div className="space-y-5">
      {privacyMask && (
        <div className="px-4 py-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>
            Mode privasi (<strong>Samarkan Kontak</strong>) sedang aktif. Nonaktifkan mode privasi di bar atas untuk mengaktifkan tautan WhatsApp.
          </span>
        </div>
      )}

      {/* Template & Field Selector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 space-y-3">
          <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
            Data yang Diminta ke Anggota
          </p>
          <div className="space-y-2 text-xs text-zinc-700 dark:text-zinc-300">
            {[
              { key: 'alamatLengkapRtRw', label: 'Alamat Lengkap Tinggal & RT/RW' },
              { key: 'wilayahTinggal', label: 'Kelurahan, Kecamatan, Kab/Kota' },
              { key: 'pekerjaan', label: 'Pekerjaan saat ini' },
              { key: 'penghasilan', label: 'Kisaran Penghasilan' },
              { key: 'pendidikanAsuransi', label: 'Pendidikan & Asuransi Kesehatan' },
              { key: 'email', label: 'Alamat Email aktif' },
            ].map((item) => (
              <label key={item.key} className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={fieldOpts[item.key as keyof WaFieldOptions]}
                  onChange={() => toggleField(item.key as keyof WaFieldOptions)}
                  className="rounded border-zinc-300 text-[#0F4C45] focus:ring-[#0F4C45]"
                />
                <span>{item.label}</span>
              </label>
            ))}
          </div>

          {previewMember && (
            <div className="pt-2">
              <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
                Pratinjau untuk {previewMember.namaLengkap}:
              </p>
              <pre className="whitespace-pre-wrap font-sans text-[11px] leading-relaxed p-3 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/70 dark:border-emerald-800/50 text-zinc-800 dark:text-zinc-200 max-h-40 overflow-y-auto custom-scroll">
                {buildMemberWaMessage(
                  previewMember,
                  template,
                  customLinkTemplate,
                  spreadsheetId,
                  fieldOpts,
                  bridgeUrl
                )}
              </pre>
            </div>
          )}
        </div>

        <div className="lg:col-span-7 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
              Template Pesan (bisa diubah bebas)
            </label>
            <button
              type="button"
              onClick={() => void handleCopyTemplate()}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-600 dark:text-zinc-400 hover:text-[#0F4C45] dark:hover:text-emerald-400"
            >
              {copiedTemplate ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  Disalin
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Salin Template
                </>
              )}
            </button>
          </div>
          <textarea
            rows={9}
            value={template}
            onChange={(e) => handleTemplateChange(e.target.value)}
            className="w-full flex-1 px-3 py-2.5 text-xs leading-relaxed bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
          />
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Placeholder otomatis: <code className="font-mono">{'{nama}'}</code>,{' '}
            <code className="font-mono">{'{alamat_tinggal}'}</code>,{' '}
            <code className="font-mono">{'{kecamatan_tinggal}'}</code>,{' '}
            <code className="font-mono">{'{pekerjaan}'}</code>,{' '}
            <code className="font-mono">{'{penghasilan}'}</code>,{' '}
            <code className="font-mono">{'{link_update}'}</code>
          </p>
        </div>
      </div>

      {/* Queue Controls */}
      <div className="border-t border-zinc-200 dark:border-zinc-800 pt-4 space-y-3">
        {standalone && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
            <select
              aria-label="Filter kab/kota antrean WA"
              value={filterKabKota}
              onChange={(e) => {
                setFilterKabKota(e.target.value);
                setFilterKecamatan('ALL');
                setFilterKelurahan('ALL');
              }}
              className="px-2.5 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
            >
              <option value="ALL">Semua Kab/Kota</option>
              {kabKotaOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {titleCase(opt.label)}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter kecamatan antrean WA"
              value={filterKecamatan}
              onChange={(e) => {
                setFilterKecamatan(e.target.value);
                setFilterKelurahan('ALL');
              }}
              className="px-2.5 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
            >
              <option value="ALL">Semua Kecamatan</option>
              {kecamatanOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {titleCase(opt.label)}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter kelurahan antrean WA"
              value={filterKelurahan}
              onChange={(e) => setFilterKelurahan(e.target.value)}
              className="px-2.5 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
            >
              <option value="ALL">Semua Kelurahan</option>
              {kelurahanOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {titleCase(opt.label)}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter jenjang antrean WA"
              value={filterJenjang}
              onChange={(e) => setFilterJenjang(e.target.value)}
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
              aria-label="Filter status pembaruan antrean WA"
              value={filterUpdateStatus}
              onChange={(e) =>
                setFilterUpdateStatus(
                  e.target.value as 'ALL' | 'BELUM_UPDATE' | 'SUDAH_UPDATE'
                )
              }
              className="px-2.5 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
            >
              <option value="ALL">Semua Status Update</option>
              <option value="BELUM_UPDATE">Belum Diperbarui</option>
              <option value="SUDAH_UPDATE">Sudah Diperbarui</option>
            </select>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search
              className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, NIA, wilayah, atau nomor..."
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
              {queueMembers.length.toLocaleString('id-ID')} siap dikirim ·{' '}
              {withPhoneStats.sent.toLocaleString('id-ID')} sudah ditandai
            </span>

            <label className="inline-flex items-center gap-1.5 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyUnsent}
                onChange={(e) => setOnlyUnsent(e.target.checked)}
                className="rounded border-zinc-300 text-[#0F4C45] focus:ring-[#0F4C45]"
              />
              Hanya yang belum dikirim
            </label>

            {standalone && hasStandaloneFilters && (
              <button
                type="button"
                onClick={resetStandaloneFilters}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-md"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                Reset
              </button>
            )}
          </div>
        </div>

        <div className="border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden">
          <div
            className={`${
              standalone ? 'max-h-[520px]' : 'max-h-64'
            } overflow-y-auto custom-scroll divide-y divide-zinc-100 dark:divide-zinc-800/80`}
          >
            {queueMembers.length === 0 ? (
              <p className="p-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
                Tidak ada anggota dengan nomor WhatsApp valid sesuai filter saat ini.
              </p>
            ) : (
              queueMembers.slice(0, maxVisibleRows).map((m) => {
                const key = getMemberKey(m);
                const isSent = Boolean(sentLog[key]);
                const msg = buildMemberWaMessage(
                  m,
                  template,
                  customLinkTemplate,
                  spreadsheetId,
                  fieldOpts,
                  bridgeUrl
                );
                const waUrl = buildWaUrl(m.noHp, msg);

                return (
                  <div
                    key={key}
                    className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {m.namaLengkap}
                        {m.jenjang && (
                          <span className="ml-2 text-[10px] font-normal text-zinc-500 dark:text-zinc-400">
                            {titleCase(m.jenjang)}
                          </span>
                        )}
                        {m.hasLocalUpdate && (
                          <span className="ml-2 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                            · Diperbarui
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono truncate">
                        {privacyMask ? '••••••••••' : m.noHp} ·{' '}
                        <span className="font-sans">
                          {titleCase(m.kelurahanTinggal || m.kelurahanPembinaan)}
                          {m.kecamatanTinggal || m.kecamatanPembinaan
                            ? `, ${titleCase(m.kecamatanTinggal || m.kecamatanPembinaan)}`
                            : ''}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleSent(key)}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors ${
                          isSent
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400'
                            : 'bg-white dark:bg-[#0D1117] border-zinc-200 dark:border-zinc-700 text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                        }`}
                      >
                        {isSent ? 'Sudah dikirim' : 'Tandai terkirim'}
                      </button>
                      {!privacyMask && waUrl ? (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => handleMarkSent(key)}
                          className="inline-flex items-center gap-1 px-3 py-1 text-[11px] font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-md transition-colors whitespace-nowrap"
                        >
                          Buka WA
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      ) : (
                        <span className="px-3 py-1 text-[11px] text-zinc-400 bg-zinc-100 dark:bg-zinc-800 rounded-md">
                          Disamarkan
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
          {queueMembers.length > maxVisibleRows && (
            <p className="px-4 py-2 text-[11px] text-zinc-500 dark:text-zinc-400 bg-zinc-50 dark:bg-zinc-900 border-t border-zinc-200 dark:border-zinc-800">
              Menampilkan {maxVisibleRows} dari{' '}
              {queueMembers.length.toLocaleString('id-ID')} anggota. Gunakan filter/pencarian, atau unduh daftar & tautan Excel di halaman <strong>Direktori Anggota</strong>.
            </p>
          )}
        </div>
      </div>

    </div>
  );
}

interface WhatsAppRequestModalProps {
  open: boolean;
  onClose: () => void;
  members: Member[];
  privacyMask: boolean;
  spreadsheetId?: string;
  customLinkTemplate?: string;
  bridgeUrl?: string;
}

export function WhatsAppRequestModal({
  open,
  onClose,
  members,
  privacyMask,
  spreadsheetId,
  customLinkTemplate,
  bridgeUrl,
}: WhatsAppRequestModalProps) {
  const withPhoneStats = useMemo(() => {
    let valid = 0;
    let invalid = 0;
    for (const m of members) {
      if (normalizeIndonesianPhone(m.noHp)) valid++;
      else invalid++;
    }
    return { valid, invalid };
  }, [members]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
      <div
        className="absolute inset-0 bg-black/45"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Kirim Permintaan Pembaruan Data via WhatsApp"
        className="relative w-full max-w-4xl max-h-[92vh] flex flex-col bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-50 flex items-center gap-2">
              <MessageCircle
                className="w-5 h-5 text-emerald-600 dark:text-emerald-400"
                aria-hidden="true"
              />
              Kirim Permintaan Update via WhatsApp
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums">
              {withPhoneStats.valid.toLocaleString('id-ID')} nomor valid ·{' '}
              {withPhoneStats.invalid.toLocaleString('id-ID')} tanpa nomor valid
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 rounded-md"
            aria-label="Tutup modal WhatsApp"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto custom-scroll p-6">
          <WhatsAppRequestPanel
            members={members}
            privacyMask={privacyMask}
            spreadsheetId={spreadsheetId}
            customLinkTemplate={customLinkTemplate}
            bridgeUrl={bridgeUrl}
          />
        </div>
      </div>
    </div>
  );
}

interface WhatsAppRequestViewProps {
  members: Member[];
  privacyMask: boolean;
  spreadsheetId?: string;
}

export function WhatsAppRequestView({
  members,
  privacyMask,
  spreadsheetId,
}: WhatsAppRequestViewProps) {
  const stats = useMemo(() => {
    let valid = 0;
    let invalid = 0;
    let updated = 0;
    for (const m of members) {
      if (normalizeIndonesianPhone(m.noHp)) valid++;
      else invalid++;
      if (m.hasLocalUpdate) updated++;
    }
    return { valid, invalid, updated };
  }, [members]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl lg:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 flex items-center gap-2.5">
            <MessageCircle
              className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0"
              aria-hidden="true"
            />
            Kirim Permintaan Update WhatsApp
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1 tabular-nums">
            {stats.valid.toLocaleString('id-ID')} nomor WA valid ·{' '}
            {stats.invalid.toLocaleString('id-ID')} tanpa nomor valid ·{' '}
            {stats.updated.toLocaleString('id-ID')} anggota sudah memperbarui data
          </p>
        </div>
      </div>

      <div className="bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 sm:p-6">
        <WhatsAppRequestPanel
          members={members}
          privacyMask={privacyMask}
          spreadsheetId={spreadsheetId}
          standalone
        />
      </div>
    </div>
  );
}

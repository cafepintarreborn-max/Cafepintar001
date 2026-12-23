import { useMemo, useState } from 'react';
import {
  X,
  Search,
  Copy,
  Check,
  ArrowLeft,
  Pencil,
  Save,
  RotateCcw,
  CheckCircle2,
  MessageCircle,
  ExternalLink,
  Link2,
  FileSpreadsheet,
} from 'lucide-react';
import type { Member, MatrixDrawerState } from '../types/community';
import {
  isActivated,
  maskEmail,
  maskPhone,
  titleCase,
} from '../lib/analytics';
import { exportDataset, getMemberExportPayload } from '../lib/exports';
import { getMemberKey } from '../lib/firestoreDb';
import {
  deleteServerMemberUpdate,
  saveServerMemberUpdate,
  writeSheetViaServerBridge,
} from '../lib/appAuth';
import {
  SheetsApiError,
  updateMemberRowInSheet,
} from '../lib/sheetsApi';
import {
  DEFAULT_WA_FIELD_OPTIONS,
  buildMemberUpdateLink,
  buildMemberWaMessage,
  buildWaTemplateFromOptions,
  buildWaUrl,
  normalizeIndonesianPhone,
  saveWaSentEntry,
} from '../lib/whatsapp';
import { ExportButtons } from './ExportButtons';
import { SortHeaderButton } from './SortHeaderButton';

interface MemberDetailDrawerProps {
  member: Member | null;
  onClose: () => void;
  privacyMask: boolean;
  onBack?: () => void;
  accessToken?: string;
  spreadsheetId?: string;
  memberTabTitle?: string;
  hasServerBridge?: boolean;
  onSheetUpdated?: () => void;
  onMemberUpdateChanged?: () => void;
  onAuthExpired?: (notice?: string) => void;
}

const PENGHASILAN_SUGGESTIONS = [
  'Kurang dari Rp. 500.000',
  'Rp. 500.000 - Rp. 1.999.999',
  'Rp. 2.000.000 - Rp. 4.999.999',
  'Rp. 5.000.000 - Rp. 9.999.999',
  'Rp. 10.000.000 ke atas',
  'Tidak Berpenghasilan',
];

function buildInitialEditForm(m: Member) {
  return {
    alamatLengkapTinggal: m.alamatLengkapTinggal ?? '',
    rtTinggal: m.rtTinggal ?? '',
    rwTinggal: m.rwTinggal ?? '',
    kodeAlamatTinggal: m.kodeAlamatTinggal ?? '',
    kelurahanTinggal: m.kelurahanTinggal ?? '',
    kecamatanTinggal: m.kecamatanTinggal ?? '',
    kabKotaTinggal: m.kabKotaTinggal ?? '',
    provinsiTinggal: m.provinsiTinggal ?? '',
    kelurahanKtp: m.kelurahanKtp ?? '',
    kecamatanKtp: m.kecamatanKtp ?? '',
    kabKotaKtp: m.kabKotaKtp ?? '',
    provinsiKtp: m.provinsiKtp ?? '',
    pekerjaan: m.pekerjaan ?? '',
    penghasilan: m.penghasilan ?? '',
    pendidikan: m.pendidikan ?? '',
    asuransiKesehatan: m.asuransiKesehatan ?? '',
    noHp: m.noHp ?? '',
    email: m.email ?? '',
    catatan: m.localUpdateCatatan ?? '',
  };
}

export function MemberDetailDrawer({
  member,
  onClose,
  privacyMask,
  onBack,
  accessToken,
  spreadsheetId,
  memberTabTitle,
  hasServerBridge = false,
  onSheetUpdated,
  onMemberUpdateChanged,
  onAuthExpired,
}: MemberDetailDrawerProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [form, setForm] = useState(() =>
    member ? buildInitialEditForm(member) : buildInitialEditForm({} as Member)
  );
  const [saving, setSaving] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmSheetSave, setConfirmSheetSave] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [showWaPanel, setShowWaPanel] = useState(false);
  const [waMessage, setWaMessage] = useState('');
  const [waCopied, setWaCopied] = useState(false);
  const [waLinkCopied, setWaLinkCopied] = useState(false);

  if (!member) return null;

  const canSendWa = !privacyMask && Boolean(normalizeIndonesianPhone(member.noHp));
  const waUrl = buildWaUrl(member.noHp, waMessage);
  const memberUpdateLink = buildMemberUpdateLink(member, undefined, spreadsheetId);

  const openWaPanel = () => {
    setWaMessage(
      buildMemberWaMessage(
        member,
        buildWaTemplateFromOptions(DEFAULT_WA_FIELD_OPTIONS),
        undefined,
        spreadsheetId
      )
    );
    setWaCopied(false);
    setWaLinkCopied(false);
    setIsEditing(false);
    setShowWaPanel((v) => !v);
  };

  const handleCopyWaMessage = async () => {
    try {
      await navigator.clipboard.writeText(waMessage);
      setWaCopied(true);
      setTimeout(() => setWaCopied(false), 1600);
    } catch {
      // Ignore
    }
  };

  const handleCopyUpdateLink = async () => {
    try {
      await navigator.clipboard.writeText(memberUpdateLink);
      setWaLinkCopied(true);
      setTimeout(() => setWaLinkCopied(false), 1600);
    } catch {
      // Ignore
    }
  };

  const startEditing = () => {
    setForm(buildInitialEditForm(member));
    setSaveError(null);
    setSaveSuccess(null);
    setConfirmReset(false);
    setConfirmSheetSave(false);
    setShowWaPanel(false);
    setIsEditing(true);
  };

  const executeSave = async (alsoWriteToSheet: boolean) => {
    setSaving(true);
    setSaveError(null);
    setSaveSuccess(null);
    try {
      let sheetMsg = '';
      if (alsoWriteToSheet && accessToken && spreadsheetId) {
        const res = await updateMemberRowInSheet(
          accessToken,
          spreadsheetId,
          {
            memberKey: getMemberKey(member),
            nia: member.nia,
            namaLengkap: member.namaLengkap,
            alamatLengkapTinggal: form.alamatLengkapTinggal,
            rtTinggal: form.rtTinggal,
            rwTinggal: form.rwTinggal,
            kodeAlamatTinggal: form.kodeAlamatTinggal,
            kelurahanTinggal: form.kelurahanTinggal,
            kecamatanTinggal: form.kecamatanTinggal,
            kabKotaTinggal: form.kabKotaTinggal,
            provinsiTinggal: form.provinsiTinggal,
            kelurahanKtp: form.kelurahanKtp,
            kecamatanKtp: form.kecamatanKtp,
            kabKotaKtp: form.kabKotaKtp,
            provinsiKtp: form.provinsiKtp,
            pekerjaan: form.pekerjaan,
            penghasilan: form.penghasilan,
            pendidikan: form.pendidikan,
            asuransiKesehatan: form.asuransiKesehatan,
            noHp: form.noHp,
            email: form.email,
          },
          { tabTitle: memberTabTitle, expectedRowNumber: member.rowIndex }
        );
        sheetMsg = ` & Google Sheets (${res.tabTitle} baris ${res.rowNumber})`;
        onSheetUpdated?.();
      } else if (alsoWriteToSheet && hasServerBridge) {
        const res = await writeSheetViaServerBridge({
          memberKey: getMemberKey(member),
          nia: member.nia,
          namaLengkap: member.namaLengkap,
          alamatLengkapTinggal: form.alamatLengkapTinggal,
          rtTinggal: form.rtTinggal,
          rwTinggal: form.rwTinggal,
          kodeAlamatTinggal: form.kodeAlamatTinggal,
          kelurahanTinggal: form.kelurahanTinggal,
          kecamatanTinggal: form.kecamatanTinggal,
          kabKotaTinggal: form.kabKotaTinggal,
          provinsiTinggal: form.provinsiTinggal,
          pekerjaan: form.pekerjaan,
          penghasilan: form.penghasilan,
          pendidikan: form.pendidikan,
          asuransiKesehatan: form.asuransiKesehatan,
          noHp: form.noHp,
          email: form.email,
          catatan: form.catatan,
        });
        sheetMsg = ` & Google Sheets (${res.tabTitle || 'Sheet'} baris ${res.rowNumber || '-'})`;
        onSheetUpdated?.();
      }

      await saveServerMemberUpdate({
        memberKey: getMemberKey(member),
        nia: member.nia,
        namaLengkap: member.namaLengkap,
        ...form,
      });
      onMemberUpdateChanged?.();

      setConfirmSheetSave(false);
      setIsEditing(false);
      setSaveSuccess(`Pembaruan berhasil disimpan ke Dashboard${sheetMsg}.`);
    } catch (err) {
      setConfirmSheetSave(false);
      if (err instanceof SheetsApiError && err.status === 401) {
        onAuthExpired?.(err.message);
        return;
      }
      setSaveError(
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan pembaruan data anggota.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if ((accessToken && spreadsheetId) || hasServerBridge) {
      setConfirmSheetSave(true);
    } else {
      void executeSave(false);
    }
  };

  const handleReset = async () => {
    setSaving(true);
    setSaveError(null);
    setSaveSuccess(null);
    try {
      await deleteServerMemberUpdate(getMemberKey(member));
      onMemberUpdateChanged?.();
      setConfirmReset(false);
      setIsEditing(false);
      setSaveSuccess('Data dikembalikan ke data asli Google Sheets.');
    } catch {
      setSaveError('Gagal mengembalikan data ke Google Sheets.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async (key: string, value: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  const active = isActivated(member);

  const infoRow = (
    label: string,
    value: string,
    copyKey?: string,
    rawCopyValue?: string
  ) => (
    <div className="flex items-start justify-between gap-4 py-2.5 border-b border-zinc-100 dark:border-zinc-800/80 last:border-b-0">
      <span className="text-xs text-zinc-500 dark:text-zinc-400 shrink-0">
        {label}
      </span>
      <div className="flex items-center gap-2 text-right min-w-0">
        <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100 break-words">
          {value || '-'}
        </span>
        {copyKey && rawCopyValue && !privacyMask && (
          <button
            type="button"
            onClick={() => handleCopy(copyKey, rawCopyValue)}
            className="text-zinc-400 hover:text-[#0F4C45] dark:hover:text-emerald-400 p-1 rounded shrink-0"
            title={`Salin ${label}`}
            aria-label={`Salin ${label}`}
          >
            {copiedKey === copyKey ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex justify-end no-print">
      <div
        className="absolute inset-0 bg-black/40"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Profil ${member.namaLengkap}`}
        className="relative w-full max-w-lg bg-white dark:bg-[#161B22] h-full border-l border-zinc-200 dark:border-zinc-800 flex flex-col"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 min-w-0">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="p-1.5 -ml-1.5 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 rounded-md"
                aria-label="Kembali ke daftar"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-50 truncate">
                {member.namaLengkap}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums mt-0.5">
                NIA {member.nia || '-'} · Jenjang {member.jenjang} ·{' '}
                <span
                  className={
                    active
                      ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                      : 'text-amber-700 dark:text-amber-400 font-medium'
                  }
                >
                  {active ? 'Sudah Aktivasi' : 'Belum Aktivasi'}
                </span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {!isEditing && (
              <>
                <button
                  type="button"
                  disabled={!canSendWa}
                  onClick={openWaPanel}
                  title={
                    privacyMask
                      ? 'Nonaktifkan Samarkan Kontak untuk mengirim WA'
                      : !normalizeIndonesianPhone(member.noHp)
                      ? 'Nomor HP anggota belum valid'
                      : 'Kirim pesan WA meminta pembaruan alamat'
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-950/70 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap"
                >
                  <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Kirim WA</span>
                </button>
                <button
                  type="button"
                  onClick={startEditing}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0F4C45] hover:bg-[#0c3f39] rounded-lg transition-colors whitespace-nowrap"
                >
                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  Ubah Data
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 rounded-md shrink-0"
              aria-label="Tutup panel"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6 custom-scroll">
          {showWaPanel && !isEditing && (
            <div className="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-800/60 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                  <MessageCircle className="w-4 h-4" aria-hidden="true" />
                  Minta Update Alamat via WhatsApp
                </p>
                <button
                  type="button"
                  onClick={() => setShowWaPanel(false)}
                  className="text-xs text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                >
                  Tutup
                </button>
              </div>
              <textarea
                rows={7}
                value={waMessage}
                onChange={(e) => setWaMessage(e.target.value)}
                aria-label="Isi pesan WhatsApp"
                className="w-full px-3 py-2 text-xs leading-relaxed bg-white dark:bg-zinc-900 border border-emerald-200 dark:border-emerald-800/60 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopyWaMessage}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 rounded-lg"
                  >
                    {waCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        Pesan Disalin
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Salin Pesan
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyUpdateLink}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 rounded-lg"
                  >
                    {waLinkCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        Link Disalin
                      </>
                    ) : (
                      <>
                        <Link2 className="w-3.5 h-3.5" />
                        Salin Link Form
                      </>
                    )}
                  </button>
                </div>
                {waUrl && (
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      saveWaSentEntry(getMemberKey(member));
                      setSaveSuccess(
                        `Tautan WhatsApp dibuka untuk ${member.namaLengkap}.`
                      );
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors"
                  >
                    Buka WhatsApp & Kirim
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )}
              </div>
            </div>
          )}

          {saveSuccess && (
            <div
              role="status"
              className="px-3.5 py-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{saveSuccess}</span>
            </div>
          )}
          {saveError && (
            <div
              role="alert"
              className="px-3.5 py-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-900 dark:text-rose-200"
            >
              {saveError}
            </div>
          )}

          {member.hasLocalUpdate && !isEditing && (
            <div className="px-4 py-3 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/80 dark:border-emerald-800/50 text-xs space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <p className="font-semibold text-emerald-900 dark:text-emerald-200">
                  Data diperbarui di Dashboard
                </p>
                {confirmReset ? (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleReset}
                      className="font-semibold text-rose-700 dark:text-rose-400 hover:underline"
                    >
                      Ya, Reset
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => setConfirmReset(false)}
                      className="text-zinc-500 hover:underline"
                    >
                      Batal
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 shrink-0"
                    title="Kembalikan ke data asli Google Sheets"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    Reset ke Sheet
                  </button>
                )}
              </div>
              <p className="text-emerald-800/90 dark:text-emerald-300/80">
                Terakhir oleh {member.localUpdatedByName || 'Pengurus'}
                {member.localUpdatedAt
                  ? ` · ${member.localUpdatedAt.toLocaleString('id-ID', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}`
                  : ''}
              </p>
              {member.localUpdateCatatan && (
                <p className="text-zinc-700 dark:text-zinc-300 italic">
                  Catatan: {member.localUpdateCatatan}
                </p>
              )}
            </div>
          )}

          {isEditing ? (
            <form onSubmit={handleSave} className="space-y-5 text-sm">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Perubahan disimpan ke database dashboard dan langsung tampil di Direktori serta hasil unduhan Excel/CSV/PDF tanpa mengubah file Google Sheets sumber.
              </p>

              {/* Section 1: Alamat Tinggal (Full + RT/RW) */}
              <fieldset className="space-y-3 border-t border-zinc-200 dark:border-zinc-800 pt-4">
                <legend className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 pr-2">
                  Alamat Tinggal (Domisili)
                </legend>
                <div>
                  <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                    Alamat Lengkap (Jalan / Gang / No. Rumah / Komplek)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={300}
                    value={form.alamatLengkapTinggal}
                    onChange={(e) =>
                      setForm({ ...form, alamatLengkapTinggal: e.target.value })
                    }
                    placeholder="Contoh: Jl. HR. Soebrantas No. 12, Perum. Griya Indah Blok B"
                    className="w-full px-3 py-2 text-sm bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                  />
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                      RT
                    </label>
                    <input
                      type="text"
                      maxLength={10}
                      value={form.rtTinggal}
                      onChange={(e) =>
                        setForm({ ...form, rtTinggal: e.target.value })
                      }
                      placeholder="001"
                      className="w-full px-3 py-2 text-sm font-mono bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                      RW
                    </label>
                    <input
                      type="text"
                      maxLength={10}
                      value={form.rwTinggal}
                      onChange={(e) =>
                        setForm({ ...form, rwTinggal: e.target.value })
                      }
                      placeholder="005"
                      className="w-full px-3 py-2 text-sm font-mono bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                      Kode Alamat
                    </label>
                    <input
                      type="text"
                      maxLength={60}
                      value={form.kodeAlamatTinggal}
                      onChange={(e) =>
                        setForm({ ...form, kodeAlamatTinggal: e.target.value })
                      }
                      placeholder="Opsional"
                      className="w-full px-3 py-2 text-sm font-mono bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                      Kelurahan
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={form.kelurahanTinggal}
                      onChange={(e) =>
                        setForm({ ...form, kelurahanTinggal: e.target.value })
                      }
                      className="w-full px-3 py-2 text-sm bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                      Kecamatan
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={form.kecamatanTinggal}
                      onChange={(e) =>
                        setForm({ ...form, kecamatanTinggal: e.target.value })
                      }
                      className="w-full px-3 py-2 text-sm bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                      Kab / Kota
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={form.kabKotaTinggal}
                      onChange={(e) =>
                        setForm({ ...form, kabKotaTinggal: e.target.value })
                      }
                      className="w-full px-3 py-2 text-sm bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                      Provinsi
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={form.provinsiTinggal}
                      onChange={(e) =>
                        setForm({ ...form, provinsiTinggal: e.target.value })
                      }
                      className="w-full px-3 py-2 text-sm bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                    />
                  </div>
                </div>
              </fieldset>

              {/* Section 2: Pekerjaan, Penghasilan, Pendidikan & Kontak */}
              <fieldset className="space-y-3 border-t border-zinc-200 dark:border-zinc-800 pt-4">
                <legend className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 pr-2">
                  Pekerjaan, Penghasilan & Kontak
                </legend>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                      Pekerjaan
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={form.pekerjaan}
                      onChange={(e) =>
                        setForm({ ...form, pekerjaan: e.target.value })
                      }
                      placeholder="Contoh: Wiraswasta, Guru, ASN"
                      className="w-full px-3 py-2 text-sm bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                      Penghasilan
                    </label>
                    <input
                      type="text"
                      list="penghasilan-options"
                      maxLength={120}
                      value={form.penghasilan}
                      onChange={(e) =>
                        setForm({ ...form, penghasilan: e.target.value })
                      }
                      placeholder="Pilih atau ketik rentang"
                      className="w-full px-3 py-2 text-sm bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                    />
                    <datalist id="penghasilan-options">
                      {PENGHASILAN_SUGGESTIONS.map((opt) => (
                        <option key={opt} value={opt} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                      Pendidikan
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={form.pendidikan}
                      onChange={(e) =>
                        setForm({ ...form, pendidikan: e.target.value })
                      }
                      className="w-full px-3 py-2 text-sm bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                      Asuransi Kesehatan
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={form.asuransiKesehatan}
                      onChange={(e) =>
                        setForm({ ...form, asuransiKesehatan: e.target.value })
                      }
                      placeholder="BPJS / KIS / Swasta / Tidak Punya"
                      className="w-full px-3 py-2 text-sm bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                      No HP
                    </label>
                    <input
                      type="tel"
                      maxLength={40}
                      value={form.noHp}
                      onChange={(e) =>
                        setForm({ ...form, noHp: e.target.value })
                      }
                      className="w-full px-3 py-2 text-sm font-mono bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                      Email
                    </label>
                    <input
                      type="email"
                      maxLength={160}
                      value={form.email}
                      onChange={(e) =>
                        setForm({ ...form, email: e.target.value })
                      }
                      className="w-full px-3 py-2 text-sm bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                    />
                  </div>
                </div>
              </fieldset>

              {/* Section 3: Alamat KTP (opsional) */}
              <fieldset className="space-y-3 border-t border-zinc-200 dark:border-zinc-800 pt-4">
                <legend className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 pr-2">
                  Alamat KTP (Opsional)
                </legend>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                      Kelurahan KTP
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={form.kelurahanKtp}
                      onChange={(e) =>
                        setForm({ ...form, kelurahanKtp: e.target.value })
                      }
                      className="w-full px-3 py-2 text-sm bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                      Kecamatan KTP
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={form.kecamatanKtp}
                      onChange={(e) =>
                        setForm({ ...form, kecamatanKtp: e.target.value })
                      }
                      className="w-full px-3 py-2 text-sm bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                      Kab / Kota KTP
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={form.kabKotaKtp}
                      onChange={(e) =>
                        setForm({ ...form, kabKotaKtp: e.target.value })
                      }
                      className="w-full px-3 py-2 text-sm bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                      Provinsi KTP
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={form.provinsiKtp}
                      onChange={(e) =>
                        setForm({ ...form, provinsiKtp: e.target.value })
                      }
                      className="w-full px-3 py-2 text-sm bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                    />
                  </div>
                </div>
              </fieldset>

              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Catatan Pembaruan (Opsional)
                </label>
                <input
                  type="text"
                  maxLength={500}
                  value={form.catatan}
                  onChange={(e) =>
                    setForm({ ...form, catatan: e.target.value })
                  }
                  placeholder="Contoh: Update hasil konfirmasi via WhatsApp"
                  className="w-full px-3 py-2 text-sm bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                />
              </div>

              <div className="sticky bottom-0 -mx-6 px-6 py-4 bg-white dark:bg-[#161B22] border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setIsEditing(false)}
                  className="px-4 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-lg transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F4C45] hover:bg-[#0c3f39] disabled:opacity-50 rounded-lg transition-colors"
                >
                  <Save className="w-3.5 h-3.5" aria-hidden="true" />
                  {saving ? 'Menyimpan...' : 'Simpan Pembaruan'}
                </button>
              </div>
            </form>
          ) : (
            <>
              {/* Completeness strip */}
              <div className="pb-5 border-b border-zinc-200 dark:border-zinc-800">
                <div className="flex items-baseline justify-between gap-4">
                  <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                    Kelengkapan Profil
                  </span>
                  <span className="font-mono text-sm font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
                    {member.profileCompleteness}%
                  </span>
                </div>
                <div className="mt-2 h-2 w-full bg-zinc-100 dark:bg-zinc-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      member.profileCompleteness >= 80
                        ? 'bg-emerald-600'
                        : member.profileCompleteness >= 50
                        ? 'bg-amber-500'
                        : 'bg-rose-500'
                    }`}
                    style={{ width: `${member.profileCompleteness}%` }}
                  />
                </div>
                {member.missingFields.length > 0 && (
                  <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
                    Belum terisi: {member.missingFields.join(', ')}.
                  </p>
                )}
              </div>

          <section>
            <h3 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-2">
              Identitas & Kontak
            </h3>
            <div className="border-t border-zinc-200 dark:border-zinc-800">
              {infoRow('ID Sistem', member.id)}
              {infoRow('Jenis Kelamin', member.jk === 'L' ? 'Laki-laki' : member.jk === 'P' ? 'Perempuan' : '-')}
              {infoRow('Tempat, Tgl Lahir', `${titleCase(member.tempatLahir)}${member.tglLahir ? `, ${member.tglLahir}` : ''}`)}
              {infoRow('Usia', member.usia !== null ? `${member.usia} tahun` : '-')}
              {infoRow('Pernikahan', member.pernikahan)}
              {infoRow('Golongan Darah', member.golDarah)}
              {infoRow(
                'No HP',
                maskPhone(member.noHp, privacyMask),
                'hp',
                member.noHp
              )}
              {infoRow(
                'Email',
                maskEmail(member.email, privacyMask),
                'email',
                member.email
              )}
            </div>
          </section>

          <section>
            <h3 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-2">
              Pembinaan & Unit UPA
            </h3>
            <div className="border-t border-zinc-200 dark:border-zinc-800">
              {infoRow('Jenjang', member.jenjang)}
              {infoRow(
                'Usia Jenjang',
                member.usiaJenjang !== null ? `${member.usiaJenjang} tahun` : '-'
              )}
              {infoRow('Status Aktivasi', member.aktivasi)}
              {infoRow('Kode UPA', member.kodeUpa)}
              {infoRow('Pembimbing / Pembina', titleCase(member.namaPembimbing))}
              {infoRow('PJ UPA', titleCase(member.pjUpa))}
              {infoRow('Amanah Struktur', member.amanahStruktur)}
              {infoRow(
                'Wilayah Pembinaan',
                `${titleCase(member.kelurahanPembinaan)}, ${titleCase(member.kecamatanPembinaan)}, ${titleCase(member.kabKotaPembinaan)}`
              )}
            </div>
          </section>

          <section>
            <h3 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-2">
              Pendidikan, Pekerjaan & Kesejahteraan
            </h3>
            <div className="border-t border-zinc-200 dark:border-zinc-800">
              {infoRow('Pendidikan', member.pendidikan)}
              {infoRow('Lembaga Pendidikan', member.lembagaPendidikan)}
              {infoRow('Pekerjaan', member.pekerjaan)}
              {infoRow('Penghasilan', member.penghasilan)}
              {infoRow('Asuransi Kesehatan', member.asuransiKesehatan)}
            </div>
          </section>

          <section>
            <h3 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-3">
              Data Alamat (3 Kategori)
            </h3>
            <div className="space-y-4">
              {[
                {
                  title: '1. Alamat Pembinaan',
                  detail: '',
                  rtRw: '',
                  kode: member.kodeAlamatPembinaan,
                  kel: member.kelurahanPembinaan,
                  kec: member.kecamatanPembinaan,
                  kab: member.kabKotaPembinaan,
                  prov: member.provinsiPembinaan,
                },
                {
                  title: '2. Alamat Tinggal (Domisili)',
                  detail: member.alamatLengkapTinggal || '',
                  rtRw: [
                    member.rtTinggal ? `RT ${member.rtTinggal}` : '',
                    member.rwTinggal ? `RW ${member.rwTinggal}` : '',
                  ]
                    .filter(Boolean)
                    .join(' / '),
                  kode: member.kodeAlamatTinggal,
                  kel: member.kelurahanTinggal,
                  kec: member.kecamatanTinggal,
                  kab: member.kabKotaTinggal,
                  prov: member.provinsiTinggal,
                },
                {
                  title: '3. Alamat KTP',
                  detail: '',
                  rtRw: '',
                  kode: member.kodeAlamatKtp,
                  kel: member.kelurahanKtp,
                  kec: member.kecamatanKtp,
                  kab: member.kabKotaKtp,
                  prov: member.provinsiKtp,
                },
              ].map((addr) => {
                const hasData =
                  addr.detail ||
                  addr.rtRw ||
                  addr.kode ||
                  addr.kel ||
                  addr.kec ||
                  addr.kab ||
                  addr.prov;
                return (
                  <div
                    key={addr.title}
                    className="border-t border-zinc-200 dark:border-zinc-800 pt-2.5"
                  >
                    <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-1">
                      {addr.title}
                    </p>
                    {hasData ? (
                      <>
                        {addr.detail && infoRow('Alamat Lengkap', addr.detail)}
                        {addr.rtRw && infoRow('RT / RW', addr.rtRw)}
                        {infoRow('Kode Alamat', addr.kode)}
                        {infoRow('Kelurahan', titleCase(addr.kel))}
                        {infoRow('Kecamatan', titleCase(addr.kec))}
                        {infoRow('Kab / Kota', titleCase(addr.kab))}
                        {infoRow('Provinsi', titleCase(addr.prov))}
                      </>
                    ) : (
                      <p className="text-xs text-zinc-400 dark:text-zinc-500 py-1">
                        Data alamat belum terisi di Google Sheets.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
            </>
          )}
        </div>
      </div>

      {/* Explicit Confirmation Modal before updating Google Sheets */}
      {confirmSheetSave && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/50"
            onClick={() => !saving && setConfirmSheetSave(false)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Konfirmasi Simpan ke Google Sheets"
            className="relative w-full max-w-md bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-4"
          >
            <h3 className="font-display text-base font-bold text-zinc-900 dark:text-zinc-50">
              Perbarui langsung di Google Sheets?
            </h3>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Perubahan data untuk <strong>{member.namaLengkap}</strong> (NIA{' '}
              <span className="font-mono">{member.nia || '-'}</span>, baris{' '}
              <span className="font-mono">{member.rowIndex}</span>) akan ditulis
              ke tab <strong>{memberTabTitle || 'Data Anggota'}</strong> di
              Google Sheets dan disimpan ke Dashboard.
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={saving}
                onClick={() => setConfirmSheetSave(false)}
                className="px-3 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-lg"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void executeSave(false)}
                className="px-3 py-2 text-xs font-medium text-zinc-800 dark:text-zinc-200 border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 rounded-lg"
              >
                Hanya Dashboard
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void executeSave(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F4C45] hover:bg-[#0c3f39] disabled:opacity-50 rounded-lg"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                {saving ? 'Menyimpan...' : 'Ya, Perbarui Sheet'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface MemberListDrawerProps {
  drawer: MatrixDrawerState | null;
  onClose: () => void;
  onSelectMember: (member: Member) => void;
  privacyMask: boolean;
}

export function MemberListDrawer({
  drawer,
  onClose,
  onSelectMember,
  privacyMask,
}: MemberListDrawerProps) {
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<'nama' | 'jenjang' | 'wilayah' | 'status'>('nama');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const toggleSort = (key: 'nama' | 'jenjang' | 'wilayah' | 'status') => {
    if (sortBy === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(key);
      setSortDir('asc');
    }
  };

  const filtered = useMemo(() => {
    if (!drawer) return [];
    const q = query.trim().toLowerCase();
    if (!q) return drawer.members;
    return drawer.members.filter(
      (m) =>
        m.namaLengkap.toLowerCase().includes(q) ||
        m.nia.toLowerCase().includes(q) ||
        m.kecamatanPembinaan.toLowerCase().includes(q) ||
        m.kelurahanPembinaan.toLowerCase().includes(q) ||
        m.kodeUpa.toLowerCase().includes(q) ||
        m.namaPembimbing.toLowerCase().includes(q)
    );
  }, [drawer, query]);

  const sorted = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case 'nama':
          return a.namaLengkap.localeCompare(b.namaLengkap, 'id') * dir;
        case 'jenjang':
          return a.jenjang.localeCompare(b.jenjang, 'id') * dir;
        case 'wilayah':
          return a.kecamatanPembinaan.localeCompare(b.kecamatanPembinaan, 'id') * dir;
        case 'status':
          return ((isActivated(a) ? 1 : 0) - (isActivated(b) ? 1 : 0)) * dir;
      }
    });
  }, [filtered, sortBy, sortDir]);

  if (!drawer) return null;

  const handleExport = (format: 'csv' | 'xlsx' | 'pdf') => {
    const payload = getMemberExportPayload(sorted, format === 'pdf');
    exportDataset(format, {
      filename: `cafepintar-${drawer.title}`,
      sheetName: drawer.title,
      title: drawer.title,
      subtitle: `${drawer.subtitle} · ${sorted.length.toLocaleString('id-ID')} anggota`,
      headers: payload.headers,
      rows: payload.rows,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end no-print">
      <div
        className="absolute inset-0 bg-black/40"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={drawer.title}
        className="relative w-full max-w-2xl bg-white dark:bg-[#161B22] h-full border-l border-zinc-200 dark:border-zinc-800 flex flex-col"
      >
        <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-50 truncate">
              {drawer.title}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums mt-0.5">
              {drawer.subtitle} · {drawer.members.length.toLocaleString('id-ID')} anggota
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 rounded-md shrink-0"
            aria-label="Tutup panel"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search & Export */}
        <div className="px-6 py-3 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[180px]">
            <Search
              className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari nama, NIA, kelurahan, atau pembina..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
            />
          </div>
          <ExportButtons
            compact
            onCsv={() => handleExport('csv')}
            onExcel={() => handleExport('xlsx')}
            onPdf={() => handleExport('pdf')}
          />
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto custom-scroll">
          {sorted.length === 0 ? (
            <div className="p-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
              Tidak ada anggota yang cocok dengan pencarian ini.
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-zinc-50 dark:bg-zinc-900/95 border-b border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                <tr>
                  <th className="py-2.5 px-6">
                    <SortHeaderButton
                      label="Anggota"
                      active={sortBy === 'nama'}
                      dir={sortDir}
                      onClick={() => toggleSort('nama')}
                    />
                  </th>
                  <th className="py-2.5 px-3">
                    <SortHeaderButton
                      label="Jenjang"
                      active={sortBy === 'jenjang'}
                      dir={sortDir}
                      onClick={() => toggleSort('jenjang')}
                    />
                  </th>
                  <th className="py-2.5 px-3">
                    <SortHeaderButton
                      label="Wilayah"
                      active={sortBy === 'wilayah'}
                      dir={sortDir}
                      onClick={() => toggleSort('wilayah')}
                    />
                  </th>
                  <th className="py-2.5 px-6 text-right">
                    <SortHeaderButton
                      label="Status"
                      align="right"
                      active={sortBy === 'status'}
                      dir={sortDir}
                      onClick={() => toggleSort('status')}
                    />
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80 text-sm">
                {sorted.slice(0, 250).map((m) => {
                  const active = isActivated(m);
                  return (
                    <tr
                      key={`${m.id}-${m.rowIndex}`}
                      onClick={() => onSelectMember(m)}
                      className="cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors"
                    >
                      <td className="py-3 px-6">
                        <p className="font-medium text-zinc-900 dark:text-zinc-100">
                          {m.namaLengkap}
                        </p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums mt-0.5">
                          {m.nia || '-'} · {maskPhone(m.noHp, privacyMask)}
                        </p>
                      </td>
                      <td className="py-3 px-3 text-xs text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                        {m.jenjang}
                      </td>
                      <td className="py-3 px-3 text-xs text-zinc-600 dark:text-zinc-400">
                        {titleCase(m.kecamatanPembinaan)}
                      </td>
                      <td className="py-3 px-6 text-right text-xs whitespace-nowrap">
                        <span
                          className={
                            active
                              ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                              : 'text-amber-700 dark:text-amber-400 font-medium'
                          }
                        >
                          {active ? 'Sudah' : 'Belum'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {sorted.length > 250 && (
            <p className="px-6 py-3 text-xs text-zinc-500 dark:text-zinc-400 border-t border-zinc-200 dark:border-zinc-800">
              Menampilkan 250 dari {sorted.length.toLocaleString('id-ID')} anggota. Gunakan pencarian atau unduh CSV/Excel untuk melihat seluruh daftar.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

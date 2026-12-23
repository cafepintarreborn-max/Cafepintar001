import { useState } from 'react';
import {
  X,
  Copy,
  Check,
  FileSpreadsheet,
  ExternalLink,
  PlugZap,
  CheckCircle2,
  AlertCircle,
  Trash2,
} from 'lucide-react';
import {
  APPS_SCRIPT_BRIDGE_CODE,
  getSavedAppsScriptUrl,
  isValidAppsScriptUrl,
  pingAppsScriptBridge,
  saveAppsScriptUrl,
  type BridgePingResult,
} from '../lib/appsScriptBridge';
import { saveAdminSettings } from '../lib/appAuth';

interface SheetBridgeModalProps {
  open: boolean;
  onClose: () => void;
  spreadsheetUrl?: string;
  onSaved: (url: string) => void;
}

export function SheetBridgeModal({
  open,
  onClose,
  spreadsheetUrl,
  onSaved,
}: SheetBridgeModalProps) {
  const [url, setUrl] = useState<string>(() => getSavedAppsScriptUrl());
  const [copiedCode, setCopiedCode] = useState(false);
  const [testing, setTesting] = useState(false);
  const [pingResult, setPingResult] = useState<BridgePingResult | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  if (!open) return null;

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_BRIDGE_CODE);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setPingResult(null);
    setSavedNotice(false);
    try {
      const result = await pingAppsScriptBridge(url);
      setPingResult(result);
    } catch {
      setPingResult({
        ok: false,
        message:
          'Tidak dapat menghubungi Apps Script. Periksa URL dan pastikan akses Deployment diatur ke "Siapa saja" (Anyone).',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    const clean = url.trim();
    if (clean && !isValidAppsScriptUrl(clean)) {
      setPingResult({
        ok: false,
        message:
          'Format URL tidak valid. Contoh: https://script.google.com/macros/s/AKfycb.../exec',
      });
      return;
    }
    saveAppsScriptUrl(clean);
    try {
      await saveAdminSettings({ appsScriptUrl: clean });
    } catch {
      // Non-admin or offline: localStorage value is still applied
    }
    onSaved(clean);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleClear = async () => {
    setUrl('');
    saveAppsScriptUrl('');
    try {
      await saveAdminSettings({ appsScriptUrl: '' });
    } catch {
      // Ignore for non-admin
    }
    onSaved('');
    setPingResult(null);
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 no-print">
      <div
        className="absolute inset-0 bg-black/50"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Hubungkan Link Update Anggota ke Google Sheets"
        className="relative w-full max-w-2xl max-h-[90vh] flex flex-col bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-50 flex items-center gap-2">
              <FileSpreadsheet
                className="w-5 h-5 text-[#0F4C45] dark:text-emerald-400"
                aria-hidden="true"
              />
              Hubungkan ke Google Sheets (Simpan Permanen)
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Agar update anggota dari link WA, Program Komunitas, dan Absensi QR peserta langsung tersimpan permanen di Google Sheet Anda tanpa hilang saat aplikasi diperbarui.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 rounded-md"
            aria-label="Tutup panduan"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto custom-scroll p-6 space-y-5 text-xs text-zinc-700 dark:text-zinc-300">
          <div className="space-y-3">
            <div className="flex items-start gap-3">
              <span className="w-5 h-5 rounded-full bg-[#0F4C45] text-white font-semibold flex items-center justify-center shrink-0 text-[11px]">
                1
              </span>
              <div className="space-y-1">
                <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                  Buka Apps Script dari Google Sheet sumber
                </p>
                <p className="text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  Di Google Sheet Anda, klik menu <strong>Ekstensi → Apps Script</strong>.
                </p>
                {spreadsheetUrl && (
                  <a
                    href={spreadsheetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#0F4C45] dark:text-emerald-400 font-medium hover:underline"
                  >
                    Buka Google Sheet Sumber
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                )}
              </div>
            </div>

            <div className="flex items-start gap-3">
              <span className="w-5 h-5 rounded-full bg-[#0F4C45] text-white font-semibold flex items-center justify-center shrink-0 text-[11px]">
                2
              </span>
              <div className="flex-1 min-w-0 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                    Salin & tempel kode script berikut (hapus kode lama terlebih dulu)
                  </p>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white bg-[#0F4C45] hover:bg-[#0c3f39] rounded-md"
                  >
                    {copiedCode ? (
                      <>
                        <Check className="w-3 h-3" />
                        Kode Disalin
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        Salin Kode Script
                      </>
                    )}
                  </button>
                </div>
                <pre className="max-h-40 overflow-auto custom-scroll p-3 rounded-lg bg-zinc-950 text-zinc-200 font-mono text-[10px] leading-relaxed border border-zinc-800">
                  {APPS_SCRIPT_BRIDGE_CODE}
                </pre>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
                  Script ini hanya memperbarui baris anggota yang cocok (ID / NIA / Nama) pada kolom alamat, RT/RW, pekerjaan, penghasilan, pendidikan, asuransi, No HP, email, serta menambah kolom <em>Waktu Update Terakhir</em> secara otomatis.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <span className="w-5 h-5 rounded-full bg-[#0F4C45] text-white font-semibold flex items-center justify-center shrink-0 text-[11px]">
                3
              </span>
              <div className="space-y-1 flex-1 min-w-0">
                <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                  Deploy sebagai Aplikasi Web & tempel URL-nya di sini
                </p>
                <p className="text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  Klik <strong>Terapkan → Deployment baru</strong> → pilih jenis <strong>Aplikasi web</strong> → atur <em>Jalankan sebagai</em>: <strong>Saya</strong>, dan <em>Yang memiliki akses</em>: <strong>Siapa saja (Anyone)</strong> → klik <strong>Terapkan</strong>, lalu salin URL Web App yang berakhiran <code className="font-mono">/exec</code>.
                </p>
              </div>
            </div>
          </div>

          <div className="border-t border-zinc-200 dark:border-zinc-800 pt-4 space-y-2.5">
            <label
              htmlFor="apps-script-url-input"
              className="block font-semibold text-zinc-900 dark:text-zinc-100"
            >
              URL Aplikasi Web Apps Script
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="apps-script-url-input"
                type="url"
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  setPingResult(null);
                  setSavedNotice(false);
                }}
                placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                className="flex-1 px-3 py-2 text-xs font-mono bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
              />
              <button
                type="button"
                disabled={testing || !url.trim()}
                onClick={() => void handleTest()}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-800 dark:text-zinc-200 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-40 rounded-lg whitespace-nowrap"
              >
                <PlugZap className="w-3.5 h-3.5" aria-hidden="true" />
                {testing ? 'Menguji...' : 'Tes Koneksi'}
              </button>
            </div>

            {pingResult && (
              <div
                role={pingResult.ok ? 'status' : 'alert'}
                className={`px-3.5 py-2.5 rounded-lg border flex items-start gap-2 ${
                  pingResult.ok
                    ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200'
                    : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/60 text-rose-900 dark:text-rose-200'
                }`}
              >
                {pingResult.ok ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <span>
                  {pingResult.message}
                  {pingResult.ok && pingResult.spreadsheetTitle && (
                    <>
                      {' '}
                      File: <strong>{pingResult.spreadsheetTitle}</strong> · Tab:{' '}
                      <strong>{pingResult.tabTitle}</strong> (
                      {pingResult.rowCount?.toLocaleString('id-ID')} baris).
                    </>
                  )}
                </span>
              </div>
            )}

            {savedNotice && (
              <div
                role="status"
                className="px-3.5 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200"
              >
                URL disimpan! Setiap link WA baru kini langsung mengirim isian anggota ke Google Sheets tanpa login Google.
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 shrink-0 bg-zinc-50 dark:bg-zinc-900/50">
          {url.trim() ? (
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 hover:underline"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              Hapus URL
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 bg-zinc-200/70 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-lg"
            >
              Tutup
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-4 py-2 text-xs font-medium text-white bg-[#0F4C45] hover:bg-[#0c3f39] rounded-lg"
            >
              Simpan Pengaturan
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

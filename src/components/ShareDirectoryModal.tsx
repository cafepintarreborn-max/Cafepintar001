import { useEffect, useState } from 'react';
import {
  X,
  Copy,
  Check,
  Share2,
  UserPlus,
  Trash2,
  ShieldCheck,
  ExternalLink,
} from 'lucide-react';
import {
  ADMIN_EMAIL,
  addDirectoryAccess,
  removeDirectoryAccess,
  subscribeDirectoryAccessList,
  type DirectoryAccessDoc,
} from '../lib/firestoreDb';
import { DEFAULT_SPREADSHEET_ID } from '../lib/sheetsApi';
import { getPublicAppOrigin } from '../lib/whatsapp';

interface ShareDirectoryModalProps {
  open: boolean;
  onClose: () => void;
  spreadsheetId?: string;
}

export function buildDirectoryShareUrl(spreadsheetId?: string): string {
  const origin = getPublicAppOrigin();
  const params = new URLSearchParams({ tab: 'direktori' });
  if (spreadsheetId && spreadsheetId !== DEFAULT_SPREADSHEET_ID) {
    params.set('sheet', spreadsheetId);
  }
  return `${origin}/?${params.toString()}`;
}

export function ShareDirectoryModal({
  open,
  onClose,
  spreadsheetId,
}: ShareDirectoryModalProps) {
  const [allowedList, setAllowedList] = useState<DirectoryAccessDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [emailInput, setEmailInput] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const shareUrl = buildDirectoryShareUrl(spreadsheetId);
  const sheetUrl = spreadsheetId
    ? `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`
    : `https://docs.google.com/spreadsheets/d/${DEFAULT_SPREADSHEET_ID}/edit`;

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setError(null);
    const unsub = subscribeDirectoryAccessList(
      (items) => {
        setAllowedList(items);
        setLoading(false);
      },
      (msg) => {
        setError(msg);
        setLoading(false);
      }
    );
    return unsub;
  }, [open]);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Ignore
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = emailInput.trim().toLowerCase();
    if (!clean) return;
    if (clean === ADMIN_EMAIL.toLowerCase()) {
      setError('Akun admin utama selalu memiliki akses penuh.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await addDirectoryAccess(clean, labelInput);
      setEmailInput('');
      setLabelInput('');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menambahkan akun Google.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemove = async (id: string) => {
    setError(null);
    try {
      await removeDirectoryAccess(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus akses.');
    }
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
        aria-label="Bagikan Link Khusus Direktori Anggota"
        className="relative w-full max-w-lg max-h-[90vh] flex flex-col bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-50 flex items-center gap-2">
              <Share2
                className="w-5 h-5 text-[#0F4C45] dark:text-emerald-400"
                aria-hidden="true"
              />
              Link Khusus Direktori Anggota
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Hanya membuka tab Direktori Anggota dan dibatasi untuk akun Google terdaftar.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 rounded-md"
            aria-label="Tutup modal bagikan direktori"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto custom-scroll p-6 space-y-5 text-xs">
          {/* Shareable Link Box */}
          <div className="space-y-2">
            <label className="block font-semibold text-zinc-800 dark:text-zinc-200">
              Tautan Publik Khusus Direktori
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                readOnly
                value={shareUrl}
                onFocus={(e) => e.target.select()}
                className="flex-1 px-3 py-2 font-mono text-[11px] bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-800 dark:text-zinc-200"
              />
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#0F4C45] hover:bg-[#0c3f39] rounded-lg whitespace-nowrap"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Disalin
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Salin Link
                  </>
                )}
              </button>
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
              Penting: pastikan email Google di bawah juga sudah Anda bagikan (minimal <em>Viewer</em> atau <em>Editor</em>) di{' '}
              <a
                href={sheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 font-medium text-[#0F4C45] dark:text-emerald-400 hover:underline"
              >
                Google Sheet Sumber
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>{' '}
              agar datanya dapat dimuat.
            </p>
            <p className="text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-lg px-3 py-2 leading-relaxed">
              Jika akun lain muncul <strong>Error 403: access_denied</strong> saat login, tambahkan email tersebut ke daftar <strong>Test users</strong> di{' '}
              <a
                href="https://console.cloud.google.com/auth/audience?project=gen-lang-client-0376681340"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 font-semibold underline hover:opacity-80"
              >
                Google Cloud Console (Audience)
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
              .
            </p>
          </div>

          {/* Add Allowed Email Form */}
          <form onSubmit={handleAdd} className="space-y-2.5 border-t border-zinc-200 dark:border-zinc-800 pt-4">
            <label className="block font-semibold text-zinc-800 dark:text-zinc-200">
              Tambahkan Akun Google yang Diizinkan
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="email"
                required
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="nama@gmail.com"
                className="sm:col-span-6 px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
              />
              <input
                type="text"
                maxLength={120}
                value={labelInput}
                onChange={(e) => setLabelInput(e.target.value)}
                placeholder="Nama/peran (opsional)"
                className="sm:col-span-4 px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
              />
              <button
                type="submit"
                disabled={submitting}
                className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-lg"
                title="Tambah email"
              >
                <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Tambah</span>
              </button>
            </div>
            {error && (
              <p role="alert" className="text-rose-600 dark:text-rose-400">
                {error}
              </p>
            )}
          </form>

          {/* Allowed Emails List */}
          <div className="space-y-2 border-t border-zinc-200 dark:border-zinc-800 pt-4">
            <p className="font-semibold text-zinc-800 dark:text-zinc-200">
              Daftar Akun Berwenang ({allowedList.length + 1})
            </p>
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden">
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 bg-emerald-50/50 dark:bg-emerald-950/20">
                <div className="min-w-0">
                  <p className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                    {ADMIN_EMAIL}
                  </p>
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                    Admin Utama (selalu diizinkan)
                  </p>
                </div>
              </div>

              {loading ? (
                <p className="px-3.5 py-4 text-center text-zinc-400">
                  Memuat daftar akses...
                </p>
              ) : allowedList.length === 0 ? (
                <p className="px-3.5 py-4 text-center text-zinc-500 dark:text-zinc-400">
                  Belum ada akun Google tambahan. Tambahkan email di atas untuk memberi akses.
                </p>
              ) : (
                allowedList.map((item) => (
                  <div
                    key={item.id}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {item.email}
                      </p>
                      {item.label && (
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                          {item.label}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRemove(item.id)}
                      className="p-1.5 text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-md shrink-0"
                      title={`Cabut akses ${item.email}`}
                      aria-label={`Cabut akses ${item.email}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="px-6 py-3.5 border-t border-zinc-200 dark:border-zinc-800 flex justify-end bg-zinc-50 dark:bg-zinc-900/50 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 bg-zinc-200/70 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-lg"
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
}

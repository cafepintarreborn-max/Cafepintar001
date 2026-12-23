import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  CheckCircle2,
  Coffee,
  Send,
  ArrowLeft,
  FileSpreadsheet,
  AlertCircle,
  X,
} from 'lucide-react';
import { auth, submitSelfUpdate } from '../lib/firestoreDb';
import {
  buildAppsScriptUrlFromId,
  submitViaAppsScriptBridge,
} from '../lib/appsScriptBridge';
import {
  googleSignIn,
  googleSignInIdentityOnly,
  getAccessToken,
  logout,
} from '../lib/firebase';
import {
  DEFAULT_SPREADSHEET_ID,
  SheetsApiError,
  fetchMemberRowForUpdate,
  updateMemberRowInSheet,
  type MemberSheetRowSnapshot,
} from '../lib/sheetsApi';
import { GoogleSignInButton } from './GoogleSignInButton';

interface SelfUpdateViewProps {
  memberKey: string;
  spreadsheetId?: string;
  bridgeId?: string;
  requestedFieldsParam?: string;
  initialNia: string;
  initialNama: string;
  initialKel: string;
  initialKec: string;
}

const PENGHASILAN_SUGGESTIONS = [
  'Kurang dari Rp. 500.000',
  'Rp. 500.000 - Rp. 1.999.999',
  'Rp. 2.000.000 - Rp. 4.999.999',
  'Rp. 5.000.000 - Rp. 9.999.999',
  'Rp. 10.000.000 ke atas',
  'Tidak Berpenghasilan',
];

interface UpdateFormState {
  nia: string;
  namaLengkap: string;
  alamatLengkapTinggal: string;
  rtTinggal: string;
  rwTinggal: string;
  kodeAlamatTinggal: string;
  kelurahanTinggal: string;
  kecamatanTinggal: string;
  kabKotaTinggal: string;
  provinsiTinggal: string;
  pekerjaan: string;
  penghasilan: string;
  pendidikan: string;
  asuransiKesehatan: string;
  noHp: string;
  email: string;
  catatan: string;
}

const FIELD_LABELS: Array<{ key: Exclude<keyof UpdateFormState, 'catatan'>; label: string }> = [
  { key: 'alamatLengkapTinggal', label: 'Alamat Lengkap Tinggal' },
  { key: 'rtTinggal', label: 'RT' },
  { key: 'rwTinggal', label: 'RW' },
  { key: 'kodeAlamatTinggal', label: 'Kode Pos/Alamat' },
  { key: 'kelurahanTinggal', label: 'Kelurahan' },
  { key: 'kecamatanTinggal', label: 'Kecamatan' },
  { key: 'kabKotaTinggal', label: 'Kab / Kota' },
  { key: 'provinsiTinggal', label: 'Provinsi' },
  { key: 'pekerjaan', label: 'Pekerjaan' },
  { key: 'penghasilan', label: 'Penghasilan' },
  { key: 'pendidikan', label: 'Pendidikan Terakhir' },
  { key: 'asuransiKesehatan', label: 'Asuransi Kesehatan' },
  { key: 'noHp', label: 'No HP / WhatsApp' },
  { key: 'email', label: 'Email Aktif' },
];

export function SelfUpdateView({
  memberKey,
  spreadsheetId = DEFAULT_SPREADSHEET_ID,
  bridgeId,
  requestedFieldsParam,
  initialNia,
  initialNama,
  initialKel,
  initialKec,
}: SelfUpdateViewProps) {
  const bridgeUrl = useMemo(
    () => (bridgeId ? buildAppsScriptUrlFromId(bridgeId) : null),
    [bridgeId]
  );

  // Determine which sections to show prominently based on ?fields= from WA link
  const requestedSet = useMemo(() => {
    const raw = (requestedFieldsParam || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (raw.length === 0) {
      return new Set(['alamat', 'wilayah', 'pekerjaan', 'penghasilan', 'pendidikan', 'email']);
    }
    return new Set(raw);
  }, [requestedFieldsParam]);

  const [showAllFields, setShowAllFields] = useState(!requestedFieldsParam);

  const showAlamatDetail = showAllFields || requestedSet.has('alamat');
  const showWilayah = showAllFields || requestedSet.has('wilayah');
  const showPekerjaan = showAllFields || requestedSet.has('pekerjaan');
  const showPenghasilan = showAllFields || requestedSet.has('penghasilan');
  const showPendidikan = showAllFields || requestedSet.has('pendidikan');
  const showEmail = showAllFields || requestedSet.has('email');

  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [checking, setChecking] = useState(!bridgeUrl);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [sheetSnapshot, setSheetSnapshot] = useState<MemberSheetRowSnapshot | null>(null);
  const [loadingSheetRow, setLoadingSheetRow] = useState(false);
  const [sheetStatus, setSheetStatus] = useState<
    'idle' | 'ready' | 'readonly_fallback' | 'not_found'
  >('idle');
  const [sheetNotice, setSheetNotice] = useState<string | null>(null);

  const [form, setForm] = useState<UpdateFormState>({
    nia: initialNia,
    namaLengkap: initialNama,
    alamatLengkapTinggal: '',
    rtTinggal: '',
    rwTinggal: '',
    kodeAlamatTinggal: '',
    kelurahanTinggal: initialKel,
    kecamatanTinggal: initialKec,
    kabKotaTinggal: 'KOTA PEKANBARU',
    provinsiTinggal: 'RIAU',
    pekerjaan: '',
    penghasilan: '',
    pendidikan: '',
    asuransiKesehatan: '',
    noHp: '',
    email: '',
    catatan: '',
  });

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedMode, setSubmittedMode] = useState<'bridge' | 'sheet' | 'dashboard' | null>(null);
  const [savedSummary, setSavedSummary] = useState<{
    tabTitle?: string;
    rowNumber?: number;
    updatedFields?: string[];
    addedColumns?: string[];
  } | null>(null);

  const loadExistingRowFromSheet = useCallback(
    async (token: string) => {
      setLoadingSheetRow(true);
      setSheetNotice(null);
      try {
        const snapshot = await fetchMemberRowForUpdate(
          token,
          spreadsheetId,
          memberKey,
          initialNia
        );
        if (!snapshot) {
          setSheetSnapshot(null);
          setSheetStatus('not_found');
          setSheetNotice(
            'Baris anggota belum ditemukan di Google Sheets. Anda tetap dapat mengirim pembaruan ke Direktori pengurus.'
          );
          return;
        }
        setSheetSnapshot(snapshot);
        setSheetStatus('ready');
        setForm((prev) => ({
          ...prev,
          nia: snapshot.values.nia || prev.nia,
          namaLengkap: snapshot.values.namaLengkap || prev.namaLengkap,
          alamatLengkapTinggal:
            snapshot.values.alamatLengkapTinggal || prev.alamatLengkapTinggal,
          rtTinggal: snapshot.values.rtTinggal || prev.rtTinggal,
          rwTinggal: snapshot.values.rwTinggal || prev.rwTinggal,
          kodeAlamatTinggal:
            snapshot.values.kodeAlamatTinggal || prev.kodeAlamatTinggal,
          kelurahanTinggal:
            snapshot.values.kelurahanTinggal || prev.kelurahanTinggal,
          kecamatanTinggal:
            snapshot.values.kecamatanTinggal || prev.kecamatanTinggal,
          kabKotaTinggal: snapshot.values.kabKotaTinggal || prev.kabKotaTinggal,
          provinsiTinggal:
            snapshot.values.provinsiTinggal || prev.provinsiTinggal,
          pekerjaan: snapshot.values.pekerjaan || prev.pekerjaan,
          penghasilan: snapshot.values.penghasilan || prev.penghasilan,
          pendidikan: snapshot.values.pendidikan || prev.pendidikan,
          asuransiKesehatan:
            snapshot.values.asuransiKesehatan || prev.asuransiKesehatan,
          noHp: snapshot.values.noHp || prev.noHp,
          email: snapshot.values.email || prev.email,
        }));
      } catch (err) {
        setSheetSnapshot(null);
        if (err instanceof SheetsApiError && err.status === 403) {
          setSheetStatus('readonly_fallback');
          setSheetNotice(
            'Akun Google ini belum memiliki akses Editor pada spreadsheet. Data tetap bisa dikirim ke Direktori Anggota.'
          );
        } else if (err instanceof SheetsApiError && err.status === 401) {
          setAccessToken(null);
          setSheetStatus('idle');
          setAuthError('Sesi Google berakhir. Silakan masuk kembali.');
        } else {
          setSheetStatus('readonly_fallback');
          setSheetNotice(
            err instanceof Error
              ? err.message
              : 'Tidak dapat membaca baris Google Sheets saat ini.'
          );
        }
      } finally {
        setLoadingSheetRow(false);
      }
    },
    [spreadsheetId, memberKey, initialNia]
  );

  useEffect(() => {
    // In Apps Script bridge mode, members do NOT need to sign in to Google at all
    if (bridgeUrl) {
      setChecking(false);
      return;
    }
    return onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setChecking(false);
      if (u?.email) {
        setForm((prev) => ({
          ...prev,
          email: prev.email || u.email || '',
        }));
      }
      if (u) {
        const token = await getAccessToken();
        if (token) {
          setAccessToken(token);
          void loadExistingRowFromSheet(token);
        }
      } else {
        setAccessToken(null);
        setSheetSnapshot(null);
        setSheetStatus('idle');
      }
    });
  }, [bridgeUrl, loadExistingRowFromSheet]);

  const handleSignInWithSheets = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const result = await googleSignIn();
      setUser(result.user);
      setAccessToken(result.accessToken);
      await loadExistingRowFromSheet(result.accessToken);
    } catch {
      setAuthError(
        'Proses masuk Google dibatalkan atau pop-up diblokir. Izinkan pop-up lalu coba lagi.'
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignInIdentityOnly = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const u = await googleSignInIdentityOnly();
      setUser(u);
      setAccessToken(null);
      setSheetStatus('readonly_fallback');
      setSheetNotice(
        'Mode pengajuan aktif. Data akan masuk ke Direktori Anggota untuk disinkronkan pengurus.'
      );
    } catch {
      setAuthError('Verifikasi identitas dibatalkan atau pop-up diblokir.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSwitchAccount = async () => {
    await logout();
    setAccessToken(null);
    setSheetSnapshot(null);
    setSheetStatus('idle');
    setSheetNotice(null);
    setSubmittedMode(null);
  };

  const getChangedFieldsSummary = (): string[] => {
    if (!sheetSnapshot) {
      return FIELD_LABELS.filter((f) => form[f.key].trim().length > 0).map(
        (f) => f.label
      );
    }
    return FIELD_LABELS.filter((f) => {
      const next = form[f.key].trim();
      const prev = (sheetSnapshot.values[f.key] ?? '').trim();
      return next.length > 0 && next !== prev;
    }).map((f) => f.label);
  };

  const handleRequestSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.namaLengkap.trim()) {
      setSubmitError('Nama lengkap wajib diisi.');
      return;
    }

    const hasAnyValue =
      form.alamatLengkapTinggal.trim() ||
      form.rtTinggal.trim() ||
      form.rwTinggal.trim() ||
      form.pekerjaan.trim() ||
      form.penghasilan.trim() ||
      form.pendidikan.trim() ||
      form.asuransiKesehatan.trim() ||
      form.noHp.trim() ||
      form.email.trim();

    if (!hasAnyValue) {
      setSubmitError('Mohon isi minimal satu data pembaruan sebelum mengirim.');
      return;
    }

    setSubmitError(null);
    if (bridgeUrl) {
      void executeBridgeWrite();
    } else if (accessToken && sheetStatus === 'ready' && sheetSnapshot) {
      setConfirmOpen(true);
    } else {
      void executeDashboardSubmission();
    }
  };

  const executeBridgeWrite = async () => {
    if (!bridgeUrl) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const result = await submitViaAppsScriptBridge(bridgeUrl, {
        memberKey,
        nia: form.nia,
        namaLengkap: form.namaLengkap,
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

      setSavedSummary({
        tabTitle: result.tabTitle,
        rowNumber: result.rowNumber,
        updatedFields: result.updatedFields,
        addedColumns: result.addedColumns,
      });
      setSubmittedMode('bridge');
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Gagal mengirim data ke Google Sheets. Periksa koneksi internet Anda lalu coba lagi.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const executeDashboardSubmission = async () => {
    setSubmitting(true);
    setSubmitError(null);
    try {
      await submitSelfUpdate({
        memberKey,
        ...form,
      });
      setSavedSummary(null);
      setSubmittedMode('dashboard');
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Gagal mengirim pembaruan data. Pastikan akun Google Anda sudah terverifikasi.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const executeDirectSheetWrite = async () => {
    if (!accessToken || !sheetSnapshot) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const result = await updateMemberRowInSheet(
        accessToken,
        spreadsheetId,
        {
          memberKey,
          nia: form.nia,
          namaLengkap: form.namaLengkap,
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
        },
        {
          tabTitle: sheetSnapshot.tabTitle,
          expectedRowNumber: sheetSnapshot.rowNumber,
        }
      );

      try {
        await submitSelfUpdate({
          memberKey,
          ...form,
          catatan:
            form.catatan.trim() ||
            `Diperbarui langsung ke Google Sheets (${result.tabTitle} baris ${result.rowNumber})`,
        });
      } catch {
        // Non-blocking since Sheet write already succeeded
      }

      setConfirmOpen(false);
      setSavedSummary(result);
      setSubmittedMode('sheet');
    } catch (err) {
      setConfirmOpen(false);
      if (err instanceof SheetsApiError && err.status === 403) {
        setSheetStatus('readonly_fallback');
        setSheetNotice(
          'Akun Google ini tidak memiliki izin Editor. Anda tetap dapat mengirim data sebagai pengajuan ke pengurus.'
        );
      }
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Gagal menulis perubahan ke Google Sheets.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const changedFields = getChangedFieldsSummary();
  const needsAuthGate = !bridgeUrl && !user;

  return (
    <div className="min-h-screen bg-[#F6F7F8] dark:bg-[#0D1117] text-zinc-900 dark:text-zinc-100 flex flex-col">
      <header className="h-14 px-5 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#161B22] flex items-center justify-between gap-4">
        <span className="inline-flex items-center gap-2 font-display text-base font-bold tracking-tight">
          <Coffee
            className="w-4 h-4 text-[#0F4C45] dark:text-emerald-400"
            aria-hidden="true"
          />
          Cafepintar
        </span>
        <div className="flex items-center gap-4">
          {!bridgeUrl && user && (
            <button
              type="button"
              onClick={handleSwitchAccount}
              className="text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
            >
              Ganti Akun
            </button>
          )}
          <a
            href="/"
            className="text-xs font-medium text-zinc-500 hover:text-[#0F4C45] dark:hover:text-emerald-400 inline-flex items-center gap-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Dashboard
          </a>
        </div>
      </header>

      <main className="flex-1 w-full max-w-xl mx-auto px-4 py-8">
        <div className="bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 sm:p-8 space-y-6">
          <div>
            <p className="text-xs font-medium text-[#0F4C45] dark:text-emerald-400">
              Pemutakhiran Data Anggota
            </p>
            <h1 className="font-display text-2xl font-bold tracking-tight mt-1">
              Formulir Pembaruan Data
            </h1>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1.5 leading-relaxed">
              {initialNama ? (
                <>
                  Assalamu&apos;alaikum <strong>{initialNama}</strong>
                  {initialNia ? ` (NIA ${initialNia})` : ''}. Mohon lengkapi data di bawah ini agar catatan keanggotaan Anda di Google Sheets selalu terbaru.
                </>
              ) : (
                'Mohon lengkapi data di bawah ini agar catatan keanggotaan Anda di Google Sheets selalu terbaru.'
              )}
            </p>
          </div>

          {checking ? (
            <div className="py-8 flex justify-center">
              <div className="w-6 h-6 border-2 border-[#0F4C45] border-t-transparent rounded-full animate-spin" />
            </div>
          ) : needsAuthGate ? (
            <div className="pt-4 space-y-4 border-t border-zinc-200 dark:border-zinc-800">
              <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Tautan ini belum terhubung ke Apps Script sehingga memerlukan masuk akun Google. (Pengurus dapat mengaktifkan mode tanpa login melalui menu <strong>Atur Link Sheet</strong> di Direktori Anggota.)
              </p>
              {authError && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200"
                >
                  {authError}
                </div>
              )}
              <div className="flex flex-col items-start gap-3">
                <GoogleSignInButton
                  onClick={handleSignInWithSheets}
                  disabled={signingIn}
                  label={
                    signingIn
                      ? 'Menghubungkan...'
                      : 'Masuk Google (Simpan ke Sheet)'
                  }
                />
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={handleSignInIdentityOnly}
                  className="text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-[#0F4C45] dark:hover:text-emerald-400 underline underline-offset-2 disabled:opacity-50"
                >
                  Atau kirim pengajuan tanpa akses Google Sheets
                </button>
              </div>
            </div>
          ) : submittedMode ? (
            <div className="py-6 text-center space-y-4 border-t border-zinc-200 dark:border-zinc-800">
              <CheckCircle2
                className="w-12 h-12 text-emerald-600 dark:text-emerald-400 mx-auto"
                aria-hidden="true"
              />
              <div className="space-y-1.5">
                <h2 className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-50">
                  Terima kasih, {form.namaLengkap}!
                </h2>
                <p className="text-sm text-zinc-600 dark:text-zinc-400 max-w-md mx-auto leading-relaxed">
                  {submittedMode === 'bridge' || submittedMode === 'sheet' ? (
                    <>
                      Data terbaru Anda sudah <strong>langsung masuk ke Google Sheets</strong>
                      {savedSummary?.tabTitle ? (
                        <>
                          {' '}
                          (tab <strong>{savedSummary.tabTitle}</strong>
                          {savedSummary.rowNumber ? (
                            <>
                              , baris{' '}
                              <span className="font-mono font-semibold">
                                {savedSummary.rowNumber}
                              </span>
                            </>
                          ) : null}
                          )
                        </>
                      ) : null}
                      .
                    </>
                  ) : (
                    'Pembaruan data Anda sudah tersimpan di Direktori Anggota pengurus dan siap disinkronkan ke Google Sheets.'
                  )}
                </p>
                {savedSummary?.updatedFields && savedSummary.updatedFields.length > 0 && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400">
                    Data yang diperbarui: {savedSummary.updatedFields.join(', ')}.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setSubmittedMode(null);
                  if (!bridgeUrl && accessToken) {
                    void loadExistingRowFromSheet(accessToken);
                  }
                }}
                className="px-4 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-lg"
              >
                Perbaiki / Perbarui Lagi
              </button>
            </div>
          ) : (
            <form
              onSubmit={handleRequestSubmit}
              className="space-y-5 text-sm border-t border-zinc-200 dark:border-zinc-800 pt-5"
            >
              {bridgeUrl ? (
                <div className="px-3.5 py-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-800/60 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
                  <FileSpreadsheet
                    className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <span>
                    Terhubung ke Google Sheets komunitas. Cukup isi data yang diminta lalu tekan kirim — tanpa perlu login Google.
                  </span>
                </div>
              ) : loadingSheetRow ? (
                <div className="px-3.5 py-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-600 dark:text-zinc-400 flex items-center gap-2">
                  <div className="w-3.5 h-3.5 border-2 border-[#0F4C45] border-t-transparent rounded-full animate-spin shrink-0" />
                  Membaca data saat ini dari Google Sheets...
                </div>
              ) : sheetStatus === 'ready' && sheetSnapshot ? (
                <div className="px-3.5 py-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-800/60 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
                  <FileSpreadsheet
                    className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <span>
                    Terhubung ke <strong>{sheetSnapshot.spreadsheetTitle}</strong>{' '}
                    (tab <strong>{sheetSnapshot.tabTitle}</strong>, baris{' '}
                    <span className="font-mono">{sheetSnapshot.rowNumber}</span>).
                  </span>
                </div>
              ) : (
                sheetNotice && (
                  <div className="px-3.5 py-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{sheetNotice}</span>
                  </div>
                )
              )}

              {submitError && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-900 dark:text-rose-200"
                >
                  {submitError}
                </div>
              )}

              {/* Identity */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                    Nama Lengkap *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={160}
                    value={form.namaLengkap}
                    onChange={(e) =>
                      setForm({ ...form, namaLengkap: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                    NIA
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={form.nia}
                    onChange={(e) => setForm({ ...form, nia: e.target.value })}
                    className="w-full px-3 py-2 font-mono bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                  />
                </div>
              </div>

              {/* Residential Address */}
              {(showAlamatDetail || showWilayah) && (
                <fieldset className="space-y-3 border-t border-zinc-100 dark:border-zinc-800 pt-4">
                  <legend className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 pr-2">
                    Alamat Tinggal (Domisili Terbaru)
                  </legend>
                  {showAlamatDetail && (
                    <>
                      <div>
                        <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                          Alamat Lengkap (Jalan / Gang / No. Rumah / Komplek)
                        </label>
                        <textarea
                          rows={2}
                          maxLength={300}
                          value={form.alamatLengkapTinggal}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              alamatLengkapTinggal: e.target.value,
                            })
                          }
                          placeholder="Contoh: Jl. HR. Soebrantas No. 12, Perum. Griya Indah Blok B"
                          className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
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
                            className="w-full px-3 py-2 font-mono bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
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
                            className="w-full px-3 py-2 font-mono bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                            Kode Pos
                          </label>
                          <input
                            type="text"
                            maxLength={60}
                            value={form.kodeAlamatTinggal}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                kodeAlamatTinggal: e.target.value,
                              })
                            }
                            className="w-full px-3 py-2 font-mono bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                          />
                        </div>
                      </div>
                    </>
                  )}

                  {showWilayah && (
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
                            setForm({
                              ...form,
                              kelurahanTinggal: e.target.value,
                            })
                          }
                          className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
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
                            setForm({
                              ...form,
                              kecamatanTinggal: e.target.value,
                            })
                          }
                          className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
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
                          className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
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
                            setForm({
                              ...form,
                              provinsiTinggal: e.target.value,
                            })
                          }
                          className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                        />
                      </div>
                    </div>
                  )}
                </fieldset>
              )}

              {/* Profile fields */}
              {(showPekerjaan || showPenghasilan || showPendidikan || showEmail || showAllFields) && (
                <fieldset className="space-y-3 border-t border-zinc-100 dark:border-zinc-800 pt-4">
                  <legend className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 pr-2">
                    Pekerjaan, Penghasilan & Kontak
                  </legend>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {showPekerjaan && (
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
                          placeholder="Contoh: Guru, Wiraswasta, ASN"
                          className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                        />
                      </div>
                    )}
                    {showPenghasilan && (
                      <div>
                        <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                          Penghasilan
                        </label>
                        <input
                          type="text"
                          list="self-penghasilan-list"
                          maxLength={120}
                          value={form.penghasilan}
                          onChange={(e) =>
                            setForm({ ...form, penghasilan: e.target.value })
                          }
                          placeholder="Pilih atau ketik rentang"
                          className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                        />
                        <datalist id="self-penghasilan-list">
                          {PENGHASILAN_SUGGESTIONS.map((opt) => (
                            <option key={opt} value={opt} />
                          ))}
                        </datalist>
                      </div>
                    )}
                    {showPendidikan && (
                      <>
                        <div>
                          <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                            Pendidikan Terakhir
                          </label>
                          <input
                            type="text"
                            maxLength={120}
                            value={form.pendidikan}
                            onChange={(e) =>
                              setForm({ ...form, pendidikan: e.target.value })
                            }
                            className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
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
                              setForm({
                                ...form,
                                asuransiKesehatan: e.target.value,
                              })
                            }
                            placeholder="BPJS / KIS / Swasta"
                            className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                          />
                        </div>
                      </>
                    )}
                    {showAllFields && (
                      <div>
                        <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                          No HP / WhatsApp
                        </label>
                        <input
                          type="tel"
                          maxLength={40}
                          value={form.noHp}
                          onChange={(e) =>
                            setForm({ ...form, noHp: e.target.value })
                          }
                          className="w-full px-3 py-2 font-mono bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                        />
                      </div>
                    )}
                    {showEmail && (
                      <div>
                        <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                          Email Aktif
                        </label>
                        <input
                          type="email"
                          maxLength={160}
                          value={form.email}
                          onChange={(e) =>
                            setForm({ ...form, email: e.target.value })
                          }
                          className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                        />
                      </div>
                    )}
                  </div>
                </fieldset>
              )}

              {requestedFieldsParam && !showAllFields && (
                <button
                  type="button"
                  onClick={() => setShowAllFields(true)}
                  className="text-xs font-medium text-[#0F4C45] dark:text-emerald-400 hover:underline"
                >
                  Tampilkan semua kolom lainnya (No HP, Pendidikan, Email, dll.)
                </button>
              )}

              <button
                type="submit"
                disabled={submitting || loadingSheetRow}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#0F4C45] hover:bg-[#0c3f39] disabled:opacity-50 rounded-lg transition-colors"
              >
                {bridgeUrl || (sheetStatus === 'ready' && sheetSnapshot) ? (
                  <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Send className="w-4 h-4" aria-hidden="true" />
                )}
                {submitting
                  ? 'Mengirim ke Google Sheets...'
                  : bridgeUrl || (sheetStatus === 'ready' && sheetSnapshot)
                  ? 'Kirim & Simpan ke Google Sheets'
                  : 'Kirim Pembaruan Data'}
              </button>
            </form>
          )}
        </div>
      </main>

      {/* Confirmation dialog for direct Editor OAuth writes */}
      {confirmOpen && sheetSnapshot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/45"
            onClick={() => !submitting && setConfirmOpen(false)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Konfirmasi Perubahan Google Sheets"
            className="relative w-full max-w-md bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <h2 className="font-display text-base font-bold text-zinc-900 dark:text-zinc-50">
                Simpan perubahan ke Google Sheets?
              </h2>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmOpen(false)}
                className="p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                aria-label="Tutup konfirmasi"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Data <strong>{form.namaLengkap}</strong> pada tab{' '}
              <strong>{sheetSnapshot.tabTitle}</strong> baris{' '}
              <strong className="font-mono">{sheetSnapshot.rowNumber}</strong> di{' '}
              <strong>{sheetSnapshot.spreadsheetTitle}</strong> akan diperbarui.
            </p>
            {changedFields.length > 0 && (
              <div className="px-3 py-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-700 dark:text-zinc-300">
                <span className="font-semibold">Kolom yang diubah:</span>{' '}
                {changedFields.join(', ')}
              </div>
            )}
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmOpen(false)}
                className="px-3.5 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-lg"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void executeDirectSheetWrite()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F4C45] hover:bg-[#0c3f39] disabled:opacity-50 rounded-lg"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                {submitting ? 'Menyimpan...' : 'Ya, Perbarui Google Sheets'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

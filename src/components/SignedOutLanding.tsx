import { Coffee, FileSpreadsheet, Lock, ArrowRight } from 'lucide-react';
import { GoogleSignInButton } from './GoogleSignInButton';
import { DEFAULT_SPREADSHEET_URL } from '../lib/sheetsApi';

interface SignedOutLandingProps {
  onSignIn: () => void;
  onSwitchAccount?: () => void;
  rememberedEmail?: string | null;
  isSigningIn: boolean;
  notice: string | null;
  directoryOnly?: boolean;
}

const COVER_IMAGE = '/src/assets/images/cafepintar_community_cover_1797651013187.jpg';

export function SignedOutLanding({
  onSignIn,
  onSwitchAccount,
  rememberedEmail,
  isSigningIn,
  notice,
  directoryOnly = false,
}: SignedOutLandingProps) {
  return (
    <div className="min-h-screen bg-[#F6F7F8] dark:bg-[#0D1117] text-zinc-900 dark:text-zinc-100 flex flex-col">
      {/* Minimal Single-Row Header */}
      <header className="h-16 px-6 lg:px-10 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#161B22] flex items-center justify-between gap-8">
        <span className="font-display text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-100 whitespace-nowrap shrink-0">
          Cafepintar
        </span>
        <a
          href={DEFAULT_SPREADSHEET_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sm font-medium text-zinc-600 dark:text-zinc-400 hover:text-[#0F4C45] dark:hover:text-emerald-400 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          Sumber Spreadsheet
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </a>
      </header>

      {/* Balanced 2-Column Split Connect Canvas */}
      <main className="flex-1 flex items-center justify-center px-6 py-10 lg:py-16">
        <div className="w-full max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          {/* Left: Connection Message & Google Sign-In */}
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-medium text-[#0F4C45] dark:text-emerald-400 mb-4 tracking-wide">
              {directoryOnly
                ? 'Akses Terbatas · Link Khusus Direktori Anggota'
                : 'Dashboard Anggota · Terhubung ke Google Sheets'}
            </p>
            <h1 className="font-display text-4xl lg:text-5xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 leading-[1.12] [text-wrap:balance]">
              {directoryOnly
                ? 'Direktori Anggota Komunitas Cafepintar.'
                : 'Pusat data dan aktivitas Komunitas Cafepintar.'}
            </h1>
            <p className="mt-5 text-base leading-relaxed text-zinc-600 dark:text-zinc-400 max-w-xl">
              {directoryOnly
                ? 'Masuk dengan akun Google yang telah didaftarkan oleh admin untuk membuka tab Direktori Anggota secara langsung.'
                : 'Masuk dengan akun Google Anda yang memiliki akses ke spreadsheet komunitas untuk membuka analitik anggota secara langsung—tanpa salinan manual.'}
            </p>

            {/* Clear capability list without pill clutter */}
            <div className="mt-8 border-t border-zinc-200 dark:border-zinc-800 pt-6 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4 text-sm text-zinc-700 dark:text-zinc-300">
              <div>
                <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                  01. Program Komunitas
                </p>
                <p className="text-zinc-500 dark:text-zinc-400 mt-0.5 leading-snug">
                  Segmentasi program berdasarkan aktivasi, jenjang, dan kebutuhan wilayah.
                </p>
              </div>
              <div>
                <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                  02. Report Kegiatan
                </p>
                <p className="text-zinc-500 dark:text-zinc-400 mt-0.5 leading-snug">
                  Rekapitulasi per kecamatan, kelurahan, jenjang, dan unit pembina siap cetak.
                </p>
              </div>
              <div>
                <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                  03. Matriks Aktivitas
                </p>
                <p className="text-zinc-500 dark:text-zinc-400 mt-0.5 leading-snug">
                  Peta silang interaktif untuk menelusuri sebaran jenjang dan rasio aktivasi.
                </p>
              </div>
              <div>
                <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                  04. Direktori & Kualitas Data
                </p>
                <p className="text-zinc-500 dark:text-zinc-400 mt-0.5 leading-snug">
                  Pencarian anggota, audit kelengkapan profil, serta jadwal ulang tahun bulan ini.
                </p>
              </div>
            </div>

            {notice && (
              <div
                role="alert"
                className="mt-6 px-4 py-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-sm text-amber-900 dark:text-amber-200"
              >
                {notice}
              </div>
            )}

            <div className="mt-8 space-y-3">
              {rememberedEmail && (
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  Akun terakhir terdeteksi:{' '}
                  <span className="font-medium text-zinc-900 dark:text-zinc-100">
                    {rememberedEmail}
                  </span>
                </p>
              )}
              <div className="flex flex-wrap items-center gap-4">
                <GoogleSignInButton
                  onClick={onSignIn}
                  disabled={isSigningIn}
                  label={
                    isSigningIn
                      ? 'Menghubungkan ke Google...'
                      : rememberedEmail
                      ? 'Lanjutkan dengan Google'
                      : 'Sign in with Google'
                  }
                />
                {rememberedEmail && onSwitchAccount && (
                  <button
                    type="button"
                    disabled={isSigningIn}
                    onClick={onSwitchAccount}
                    className="text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-[#0F4C45] dark:hover:text-emerald-400 underline underline-offset-2 transition-colors disabled:opacity-50"
                  >
                    Ganti akun Google
                  </button>
                )}
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-zinc-500 dark:text-zinc-400">
              <span className="inline-flex items-center gap-1.5">
                <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                Akses baca & perbarui Google Sheets dengan konfirmasi
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                Token hanya disimpan di memori sesi
              </span>
            </div>
          </div>

          {/* Right: Editorial Community Photograph */}
          <div className="lg:col-span-6 relative rounded-xl overflow-hidden bg-zinc-200 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 min-h-[320px] lg:min-h-[500px]">
            <img
              src={COVER_IMAGE}
              alt="Suasana diskusi dan kolaborasi anggota Komunitas Cafepintar di meja kayu ruang kafe yang diterangi cahaya pagi"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
            {/* Fallback layer visible if image fails */}
            <div className="absolute inset-0 -z-10 bg-gradient-to-br from-[#0F4C45] to-zinc-900 flex items-center justify-center">
              <Coffee className="w-16 h-16 text-white/30" aria-hidden="true" />
            </div>
            {/* Measured gradient scrim with subtle caption */}
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-6 lg:p-8">
              <p className="text-sm font-medium text-white">
                Kolaborasi nyata berbasis data anggota langsung dari Google Sheets.
              </p>
              <p className="text-xs text-zinc-200 mt-1">
                Data akan dimuat seketika setelah Anda masuk dengan akun Google yang berwenang.
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

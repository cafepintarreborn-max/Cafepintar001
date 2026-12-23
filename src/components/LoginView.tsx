import { useState } from 'react';
import { Coffee, Lock, User as UserIcon, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import {
  loginWithPassword,
  setupInitialAdmin,
  type AppUser,
} from '../lib/appAuth';

interface LoginViewProps {
  adminSetupRequired: boolean;
  directoryOnly?: boolean;
  waUpdateOnly?: boolean;
  notice?: string | null;
  onAuthenticated: (user: AppUser) => void;
}

const COVER_IMAGE = '/assets/aistudio/Gemini_Generated_Image_3cdb4fa332b47978_0e2f3526.jpeg';

export function LoginView({
  adminSetupRequired,
  directoryOnly = false,
  waUpdateOnly = false,
  notice,
  onAuthenticated,
}: LoginViewProps) {
  const [username, setUsername] = useState(adminSetupRequired ? 'Admin' : '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (adminSetupRequired) {
      if (password.length < 5) {
        setError('Password Administrator minimal 5 karakter.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Konfirmasi password tidak sama.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await setupInitialAdmin(password);
        onAuthenticated(res.user);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal menyimpan password Administrator.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!username.trim() || !password) {
      setError('Username dan password wajib diisi.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await loginWithPassword(username.trim(), password);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Username atau password salah.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F8] dark:bg-[#0D1117] text-zinc-900 dark:text-zinc-100 flex flex-col">
      <header className="h-16 px-6 lg:px-10 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#161B22] flex items-center justify-between">
        <span className="font-display text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
          Cafepintar
        </span>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-10 lg:py-16">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          {/* Left: Login / First-run Admin Setup Form */}
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-medium text-[#0F4C45] dark:text-emerald-400 mb-3 tracking-wide">
              {adminSetupRequired
                ? 'Pengaturan Awal Administrator'
                : waUpdateOnly
                ? 'Akses Permintaan Update WhatsApp'
                : directoryOnly
                ? 'Akses Direktori Anggota'
                : 'Portal Komunitas Cafepintar'}
            </p>
            <h1 className="font-display text-3xl lg:text-4xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 leading-tight">
              {adminSetupRequired
                ? 'Atur Password Awal Admin'
                : waUpdateOnly
                ? 'Masuk ke Permintaan Update WA'
                : directoryOnly
                ? 'Masuk ke Direktori Anggota'
                : 'Cafepintar'}
            </h1>
            {adminSetupRequired && (
              <p className="mt-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Belum ada password Administrator yang tersimpan. Tentukan password awal untuk akun Admin agar Anda dapat langsung masuk dan mengelola pengguna lain.
              </p>
            )}

            {notice && (
              <div
                role="alert"
                className="mt-5 px-4 py-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200"
              >
                {notice}
              </div>
            )}

            <form
              onSubmit={handleSubmit}
              className="mt-6 bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-4"
            >
              <div>
                <label
                  htmlFor="login-username"
                  className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5"
                >
                  Username
                </label>
                <div className="relative">
                  <UserIcon
                    className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    id="login-username"
                    type="text"
                    autoComplete="username"
                    readOnly={adminSetupRequired}
                    required
                    value={adminSetupRequired ? 'Admin' : username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Contoh: Admin atau nama pengguna"
                    className="w-full pl-9 pr-3 py-2.5 text-sm bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C45] read-only:opacity-80"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5"
                >
                  {adminSetupRequired ? 'Password Baru Admin' : 'Password'}
                </label>
                <div className="relative">
                  <Lock
                    className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={adminSetupRequired ? 'new-password' : 'current-password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      adminSetupRequired
                        ? 'Minimal 5 karakter'
                        : 'Masukkan password Anda'
                    }
                    className="w-full pl-9 pr-10 py-2.5 text-sm bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="p-1.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 absolute right-2 top-1/2 -translate-y-1/2"
                    aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {adminSetupRequired && (
                <div>
                  <label
                    htmlFor="login-confirm-password"
                    className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5"
                  >
                    Ulangi Password Admin
                  </label>
                  <div className="relative">
                    <ShieldCheck
                      className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <input
                      id="login-confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Ketik ulang password"
                      className="w-full pl-9 pr-3 py-2.5 text-sm bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                    />
                  </div>
                </div>
              )}

              {error && (
                <p
                  role="alert"
                  className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 rounded-lg px-3 py-2"
                >
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#0F4C45] hover:bg-[#0c3f39] disabled:opacity-50 rounded-lg transition-colors"
              >
                {submitting
                  ? 'Memproses...'
                  : adminSetupRequired
                  ? 'Simpan & Masuk sebagai Admin'
                  : 'Masuk'}
              </button>
            </form>
          </div>

          {/* Right: Community Cover Image */}
          <div className="lg:col-span-6 relative rounded-xl overflow-hidden bg-[#143d3b] border border-zinc-200 dark:border-zinc-800 min-h-[280px] lg:min-h-[460px] flex items-center justify-center">
            <img
              src={COVER_IMAGE}
              alt="Logo Cafepintar Reborn - Komunitas Kopi dan Belajar"
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
            <div className="absolute inset-0 -z-10 bg-gradient-to-br from-[#0F4C45] to-zinc-900 flex items-center justify-center">
              <Coffee className="w-16 h-16 text-white/30" aria-hidden="true" />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

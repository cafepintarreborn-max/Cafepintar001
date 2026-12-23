import { useState } from 'react';
import { Lock, KeyRound, Eye, EyeOff, LogOut } from 'lucide-react';
import { changeOwnPassword, type AppUser } from '../lib/appAuth';

interface FirstLoginPasswordViewProps {
  user: AppUser;
  onComplete: (updatedUser: AppUser) => void;
  onLogout: () => void;
}

export function FirstLoginPasswordView({
  user,
  onComplete,
  onLogout,
}: FirstLoginPasswordViewProps) {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword.length < 5) {
      setError('Password baru minimal 5 karakter.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Konfirmasi password tidak cocok.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await changeOwnPassword('', newPassword);
      onComplete(res.user);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal memperbarui password.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F8] dark:bg-[#0D1117] text-zinc-900 dark:text-zinc-100 flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-8 space-y-6">
        <div className="space-y-2 text-center">
          <div className="w-12 h-12 mx-auto rounded-full bg-emerald-50 dark:bg-emerald-950/40 flex items-center justify-center">
            <KeyRound
              className="w-6 h-6 text-[#0F4C45] dark:text-emerald-400"
              aria-hidden="true"
            />
          </div>
          <h1 className="font-display text-xl font-bold text-zinc-900 dark:text-zinc-50">
            Buat Password Pribadi Anda
          </h1>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
            Selamat datang, <strong>{user.displayName}</strong> ({user.username}).
            Karena ini login pertama atau password baru di-reset Admin, silakan ganti password sementara dengan password pribadi pilihan Anda.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="first-new-password"
              className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5"
            >
              Password Baru
            </label>
            <div className="relative">
              <Lock
                className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                id="first-new-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimal 5 karakter"
                className="w-full pl-9 pr-10 py-2.5 text-sm bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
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

          <div>
            <label
              htmlFor="first-confirm-password"
              className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5"
            >
              Ulangi Password Baru
            </label>
            <div className="relative">
              <Lock
                className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                id="first-confirm-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Ketik ulang password baru"
                className="w-full pl-9 pr-3 py-2.5 text-sm bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
              />
            </div>
          </div>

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
            {submitting ? 'Menyimpan...' : 'Simpan Password & Masuk'}
          </button>
        </form>

        <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 text-center">
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            Keluar
          </button>
        </div>
      </div>
    </div>
  );
}

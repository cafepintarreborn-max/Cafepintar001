import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Users,
  ScrollText,
  Database,
  UserPlus,
  KeyRound,
  Trash2,
  RefreshCw,
  Search,
  Copy,
  Check,
  ShieldCheck,
  Download,
  X,
} from 'lucide-react';
import {
  clearAccessLogs,
  createManagedUser,
  deleteManagedUser,
  fetchAccessLogs,
  fetchAdminSettings,
  fetchAdminUsers,
  resetManagedUserPassword,
  saveAdminSettings,
  type AccessLogRecord,
  type AdminAccountInfo,
  type AppAccessScope,
  type AppUserRole,
  type ManagedUserRecord,
  type ServerAppSettings,
} from '../lib/appAuth';
import {
  APPS_SCRIPT_BRIDGE_CODE,
  saveAppsScriptUrl,
} from '../lib/appsScriptBridge';
import { exportDataset } from '../lib/exports';
import { extractSpreadsheetId } from '../lib/sheetsApi';

interface AdminViewProps {
  onSheetConfigChanged?: (newSpreadsheetId?: string) => void;
}

type AdminTab = 'users' | 'logs' | 'sheet';

function formatIdTime(iso: string | null): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AdminView({ onSheetConfigChanged }: AdminViewProps) {
  const [tab, setTab] = useState<AdminTab>('users');

  // Users state
  const [adminAccount, setAdminAccount] = useState<AdminAccountInfo | null>(null);
  const [users, setUsers] = useState<ManagedUserRecord[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [userNotice, setUserNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Create user form
  const [newUsername, setNewUsername] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<AppUserRole>('user');
  const [newScope, setNewScope] = useState<AppAccessScope>('all');
  const [creating, setCreating] = useState(false);

  // Reset password modal
  const [resetTarget, setResetTarget] = useState<ManagedUserRecord | null>(null);
  const [resetPasswordVal, setResetPasswordVal] = useState('');
  const [resetting, setResetting] = useState(false);

  // Delete user confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<ManagedUserRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Logs state
  const [logs, setLogs] = useState<AccessLogRecord[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [logSearch, setLogSearch] = useState('');
  const [logActionFilter, setLogActionFilter] = useState('ALL');
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);

  // Settings state
  const [settings, setSettings] = useState<ServerAppSettings | null>(null);
  const [bridgeUrlInput, setBridgeUrlInput] = useState('');
  const [sheetInput, setSheetInput] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsNotice, setSettingsNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const loadUsers = useCallback(async () => {
    setLoadingUsers(true);
    try {
      const res = await fetchAdminUsers();
      setAdminAccount(res.adminAccount);
      setUsers(res.users);
    } catch (err) {
      setUserNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal memuat daftar pengguna.',
      });
    } finally {
      setLoadingUsers(false);
    }
  }, []);

  const loadLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const res = await fetchAccessLogs();
      setLogs(res.logs);
    } catch {
      // Non-blocking
    } finally {
      setLoadingLogs(false);
    }
  }, []);

  const loadSettings = useCallback(async () => {
    try {
      const res = await fetchAdminSettings();
      setSettings(res.settings);
      setBridgeUrlInput(res.settings.appsScriptUrl || '');
      setSheetInput(res.settings.defaultSpreadsheetId || '');
    } catch {
      // Non-blocking
    }
  }, []);

  useEffect(() => {
    void loadUsers();
    void loadLogs();
    void loadSettings();
  }, [loadUsers, loadLogs, loadSettings]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserNotice(null);
    setCreating(true);
    try {
      const res = await createManagedUser({
        username: newUsername.trim(),
        displayName: newDisplayName.trim() || newUsername.trim(),
        password: newPassword,
        role: newRole,
        accessScope: newRole === 'admin' ? 'all' : newScope,
      });
      setUsers((prev) => [...prev, res.user]);
      setNewUsername('');
      setNewDisplayName('');
      setNewPassword('');
      setNewRole('user');
      setNewScope('all');
      setUserNotice({
        type: 'success',
        text: `Akun "${res.user.username}" berhasil dibuat. Pengguna wajib mengganti password saat login pertama.`,
      });
      void loadLogs();
    } catch (err) {
      setUserNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal membuat akun pengguna.',
      });
    } finally {
      setCreating(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetting(true);
    setUserNotice(null);
    try {
      const res = await resetManagedUserPassword(resetTarget.id, resetPasswordVal);
      setUsers((prev) => prev.map((u) => (u.id === res.user.id ? res.user : u)));
      setUserNotice({
        type: 'success',
        text: `Password "${resetTarget.username}" telah di-reset. Pengguna wajib menggantinya saat login berikutnya.`,
      });
      setResetTarget(null);
      setResetPasswordVal('');
      void loadLogs();
    } catch (err) {
      setUserNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal mereset password.',
      });
    } finally {
      setResetting(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setUserNotice(null);
    try {
      await deleteManagedUser(deleteTarget.id);
      setUsers((prev) => prev.filter((u) => u.id !== deleteTarget.id));
      setUserNotice({
        type: 'success',
        text: `Akun "${deleteTarget.username}" telah dihapus.`,
      });
      setDeleteTarget(null);
      void loadLogs();
    } catch (err) {
      setUserNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menghapus akun.',
      });
    } finally {
      setDeleting(false);
    }
  };

  const logActions = useMemo(() => {
    const s = new Set<string>();
    logs.forEach((l) => {
      if (l.action) s.add(l.action);
    });
    return Array.from(s).sort();
  }, [logs]);

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return logs.filter((l) => {
      if (logActionFilter !== 'ALL' && l.action !== logActionFilter) return false;
      if (!q) return true;
      return (
        l.username.toLowerCase().includes(q) ||
        l.displayName.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        l.detail.toLowerCase().includes(q) ||
        l.ip.toLowerCase().includes(q)
      );
    });
  }, [logs, logSearch, logActionFilter]);

  const handleClearLogs = async () => {
    try {
      const res = await clearAccessLogs();
      setLogs(res.logs);
      setClearConfirmOpen(false);
    } catch {
      setClearConfirmOpen(false);
    }
  };

  const handleExportLogs = () => {
    exportDataset('csv', {
      filename: 'log-akses-cafepintar',
      sheetName: 'Log Akses',
      title: 'Log Akses Pengguna Cafepintar',
      headers: ['Waktu', 'Username', 'Nama', 'Peran', 'Aktivitas', 'Keterangan', 'IP'],
      rows: filteredLogs.map((l) => [
        formatIdTime(l.timestamp),
        l.username,
        l.displayName,
        l.role,
        l.action,
        l.detail,
        l.ip,
      ]),
    });
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsNotice(null);
    setSavingSettings(true);
    try {
      const parsedSheetId = sheetInput.trim()
        ? extractSpreadsheetId(sheetInput) || sheetInput.trim()
        : undefined;
      const res = await saveAdminSettings({
        appsScriptUrl: bridgeUrlInput.trim(),
        defaultSpreadsheetId: parsedSheetId,
      });
      setSettings(res.settings);
      saveAppsScriptUrl(res.settings.appsScriptUrl);
      setSettingsNotice({
        type: 'success',
        text: 'Pengaturan sumber data berhasil disimpan di server untuk seluruh pengguna.',
      });
      onSheetConfigChanged?.(res.settings.defaultSpreadsheetId);
      void loadLogs();
    } catch (err) {
      setSettingsNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.',
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_BRIDGE_CODE);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl lg:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Admin & Log Akses
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            Kelola akun pengguna, reset password, pantau riwayat akses, dan atur koneksi Google Sheet tanpa login Google.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-zinc-200/70 dark:bg-zinc-800 rounded-lg self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              tab === 'users'
                ? 'bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
            }`}
          >
            <Users className="w-3.5 h-3.5" aria-hidden="true" />
            Pengguna ({users.length + 1})
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('logs');
              void loadLogs();
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              tab === 'logs'
                ? 'bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
            }`}
          >
            <ScrollText className="w-3.5 h-3.5" aria-hidden="true" />
            Log Akses ({logs.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('sheet')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              tab === 'sheet'
                ? 'bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
            }`}
          >
            <Database className="w-3.5 h-3.5" aria-hidden="true" />
            Sumber Sheet
          </button>
        </div>
      </div>

      {/* TAB 1: USERS */}
      {tab === 'users' && (
        <div className="space-y-6">
          {userNotice && (
            <div
              role={userNotice.type === 'error' ? 'alert' : 'status'}
              className={`px-4 py-3 rounded-lg border text-xs flex items-center justify-between gap-3 ${
                userNotice.type === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200'
                  : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/60 text-rose-900 dark:text-rose-200'
              }`}
            >
              <span>{userNotice.text}</span>
              <button
                type="button"
                onClick={() => setUserNotice(null)}
                className="opacity-70 hover:opacity-100"
                aria-label="Tutup pemberitahuan"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Create User Form */}
          <form
            onSubmit={handleCreateUser}
            className="bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center gap-2">
              <UserPlus
                className="w-4 h-4 text-[#0F4C45] dark:text-emerald-400"
                aria-hidden="true"
              />
              <h2 className="font-display text-base font-bold text-zinc-900 dark:text-zinc-50">
                Buat Akun Pengguna Baru
              </h2>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Password yang Anda buat bersifat sementara — pemilik akun wajib menggantinya sendiri saat pertama kali login.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
              <div>
                <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Username
                </label>
                <input
                  type="text"
                  required
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="cth: budi.santoso"
                  className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                />
              </div>
              <div>
                <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  value={newDisplayName}
                  onChange={(e) => setNewDisplayName(e.target.value)}
                  placeholder="cth: Budi Santoso"
                  className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                />
              </div>
              <div>
                <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Password Sementara
                </label>
                <input
                  type="text"
                  required
                  minLength={5}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimal 5 karakter"
                  className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                />
              </div>
              <div>
                <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Peran & Akses
                </label>
                <div className="flex gap-1.5">
                  <select
                    aria-label="Peran pengguna"
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as AppUserRole)}
                    className="flex-1 px-2 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                  >
                    <option value="user">User</option>
                    <option value="admin">Admin</option>
                  </select>
                  {newRole === 'user' && (
                    <select
                      aria-label="Batasan menu pengguna"
                      value={newScope}
                      onChange={(e) => setNewScope(e.target.value as AppAccessScope)}
                      className="flex-1 px-2 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                    >
                      <option value="all">Semua Menu</option>
                      <option value="directory">Direktori</option>
                    </select>
                  )}
                </div>
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={creating}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F4C45] hover:bg-[#0c3f39] disabled:opacity-50 rounded-lg transition-colors"
                >
                  <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                  {creating ? 'Membuat...' : 'Tambah Akun'}
                </button>
              </div>
            </div>
          </form>

          {/* Users Table */}
          <div className="bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Daftar Akun Terdaftar
              </h3>
              <button
                type="button"
                onClick={() => void loadUsers()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-md"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingUsers ? 'animate-spin' : ''}`} />
                Muat Ulang
              </button>
            </div>
            <div className="overflow-x-auto custom-scroll">
              <table className="w-full text-left text-xs min-w-[720px]">
                <thead className="bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Username & Nama</th>
                    <th className="py-3 px-4 font-semibold">Peran</th>
                    <th className="py-3 px-4 font-semibold">Hak Menu</th>
                    <th className="py-3 px-4 font-semibold">Status Password</th>
                    <th className="py-3 px-4 font-semibold">Login Terakhir</th>
                    <th className="py-3 px-4 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
                  {adminAccount && (
                    <tr className="bg-emerald-50/40 dark:bg-emerald-950/15">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                          {adminAccount.username}
                        </p>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          {adminAccount.displayName}
                        </p>
                      </td>
                      <td className="py-3 px-4 font-medium text-[#0F4C45] dark:text-emerald-400 inline-flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        Administrator Utama
                      </td>
                      <td className="py-3 px-4 text-zinc-700 dark:text-zinc-300">
                        Semua Menu + Admin
                      </td>
                      <td className="py-3 px-4 text-emerald-700 dark:text-emerald-400 font-medium">
                        {adminAccount.managedByEnv ? 'Diatur via Secret' : 'Aktif'}
                      </td>
                      <td className="py-3 px-4 text-zinc-500 dark:text-zinc-400 tabular-nums">
                        {formatIdTime(adminAccount.lastLoginAt)}
                      </td>
                      <td className="py-3 px-4 text-right text-zinc-400">
                        Utama
                      </td>
                    </tr>
                  )}

                  {users.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-10 text-center text-zinc-500 dark:text-zinc-400"
                      >
                        Belum ada akun pengguna tambahan. Buat akun pertama melalui formulir di atas.
                      </td>
                    </tr>
                  ) : (
                    users.map((u) => (
                      <tr key={u.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                        <td className="py-3 px-4">
                          <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                            {u.username}
                          </p>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                            {u.displayName}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-zinc-700 dark:text-zinc-300 capitalize">
                          {u.role === 'admin' ? 'Administrator' : 'User'}
                        </td>
                        <td className="py-3 px-4 text-zinc-700 dark:text-zinc-300">
                          {u.role === 'admin'
                            ? 'Semua Menu + Admin'
                            : u.accessScope === 'directory'
                            ? 'Hanya Direktori'
                            : 'Semua Menu'}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={
                              u.mustChangePassword
                                ? 'font-medium text-amber-700 dark:text-amber-400'
                                : 'font-medium text-emerald-700 dark:text-emerald-400'
                            }
                          >
                            {u.mustChangePassword
                              ? 'Wajib ganti saat login'
                              : 'Password pribadi aktif'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-zinc-500 dark:text-zinc-400 tabular-nums">
                          {formatIdTime(u.lastLoginAt)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setResetTarget(u);
                              setResetPasswordVal('');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium text-zinc-700 dark:text-zinc-200 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-md"
                            title={`Reset password ${u.username}`}
                          >
                            <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                            Reset Password
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(u)}
                            className="inline-flex items-center p-1.5 text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-md"
                            title={`Hapus akun ${u.username}`}
                            aria-label={`Hapus akun ${u.username}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ACCESS LOGS */}
      {tab === 'logs' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
            <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
              <div className="relative flex-1">
                <Search
                  className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  placeholder="Cari username, nama, aktivitas, atau IP..."
                  className="w-full pl-9 pr-3 py-2 text-xs bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                />
              </div>
              <select
                aria-label="Filter aktivitas log"
                value={logActionFilter}
                onChange={(e) => setLogActionFilter(e.target.value)}
                className="px-3 py-2 text-xs bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100"
              >
                <option value="ALL">Semua Aktivitas</option>
                {logActions.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void loadLogs()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-lg"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingLogs ? 'animate-spin' : ''}`} />
                Muat Ulang
              </button>
              <button
                type="button"
                onClick={handleExportLogs}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#0F4C45] hover:bg-[#0c3f39] text-white rounded-lg"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={() => setClearConfirmOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 hover:bg-rose-100 dark:hover:bg-rose-950/50 rounded-lg"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Bersihkan
              </button>
            </div>
          </div>

          <div className="bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto custom-scroll">
              <table className="w-full text-left text-xs min-w-[780px]">
                <thead className="bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Waktu</th>
                    <th className="py-3 px-4 font-semibold">Username</th>
                    <th className="py-3 px-4 font-semibold">Peran</th>
                    <th className="py-3 px-4 font-semibold">Aktivitas</th>
                    <th className="py-3 px-4 font-semibold">Keterangan</th>
                    <th className="py-3 px-4 font-semibold">IP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
                  {filteredLogs.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-10 text-center text-zinc-500 dark:text-zinc-400"
                      >
                        Belum ada catatan log yang sesuai.
                      </td>
                    </tr>
                  ) : (
                    filteredLogs.map((l) => (
                      <tr key={l.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                        <td className="py-2.5 px-4 whitespace-nowrap text-zinc-500 dark:text-zinc-400 tabular-nums">
                          {formatIdTime(l.timestamp)}
                        </td>
                        <td className="py-2.5 px-4">
                          <p className="font-medium text-zinc-900 dark:text-zinc-100">
                            {l.username}
                          </p>
                          {l.displayName && l.displayName !== l.username && l.displayName !== '-' && (
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              {l.displayName}
                            </p>
                          )}
                        </td>
                        <td className="py-2.5 px-4 capitalize text-zinc-600 dark:text-zinc-300">
                          {l.role}
                        </td>
                        <td className="py-2.5 px-4 font-medium whitespace-nowrap">
                          <span
                            className={
                              l.action === 'Gagal Login'
                                ? 'text-rose-700 dark:text-rose-400'
                                : l.action === 'Login' || l.action === 'Ubah Password Pertama'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-zinc-800 dark:text-zinc-200'
                            }
                          >
                            {l.action}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-zinc-600 dark:text-zinc-300">
                          {l.detail}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-[11px] text-zinc-400">
                          {l.ip}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: SHEET SOURCE */}
      {tab === 'sheet' && (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveSettings}
            className="bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-4 text-xs"
          >
            <div>
              <h2 className="font-display text-base font-bold text-zinc-900 dark:text-zinc-50">
                Koneksi Google Sheet (Tanpa Login Google)
              </h2>
              <p className="text-zinc-500 dark:text-zinc-400 mt-1 leading-relaxed">
                Agar seluruh pengguna dapat langsung melihat data setelah login Username & Password (tanpa perlu login akun Google), gunakan salah satu cara berikut:
              </p>
              <ol className="list-decimal list-inside text-zinc-600 dark:text-zinc-300 mt-2 space-y-1">
                <li>
                  <strong>Cara cepat:</strong> Buka Google Sheet sumber → <em>Share / Bagikan</em> → pilih <em>Siapa saja yang memiliki link → Pelihat (Viewer)</em>.
                </li>
                <li>
                  <strong>Cara privat + bisa update:</strong> Pasang <strong>Google Apps Script Web App</strong> di bawah ini agar Sheet tetap privat dan perubahan anggota langsung tersimpan ke Sheet.
                </li>
              </ol>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              <div>
                <label className="block font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  URL Web App Google Apps Script
                </label>
                <input
                  type="url"
                  value={bridgeUrlInput}
                  onChange={(e) => setBridgeUrlInput(e.target.value)}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="w-full px-3 py-2 font-mono text-[11px] bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                />
              </div>
              <div>
                <label className="block font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  ID atau URL Google Spreadsheet Default
                </label>
                <input
                  type="text"
                  value={sheetInput}
                  onChange={(e) => setSheetInput(e.target.value)}
                  placeholder="ID spreadsheet atau URL lengkap"
                  className="w-full px-3 py-2 font-mono text-[11px] bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                />
              </div>
            </div>

            {settingsNotice && (
              <p
                role={settingsNotice.type === 'error' ? 'alert' : 'status'}
                className={
                  settingsNotice.type === 'success'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }
              >
                {settingsNotice.text}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="text-[11px] text-zinc-400">
                {settings?.updatedAt
                  ? `Terakhir disimpan oleh ${settings.updatedBy || 'Admin'} · ${formatIdTime(settings.updatedAt)}`
                  : 'Belum ada konfigurasi tersimpan di server.'}
              </span>
              <button
                type="submit"
                disabled={savingSettings}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0F4C45] hover:bg-[#0c3f39] disabled:opacity-50 rounded-lg"
              >
                {savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan Server'}
              </button>
            </div>
          </form>

          <div className="bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold text-zinc-900 dark:text-zinc-100">
                  Kode Google Apps Script Terbaru (Mendukung Baca & Tulis)
                </h3>
                <p className="text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Jika Anda sudah memasang Apps Script sebelumnya, cukup ganti kodenya dengan versi ini lalu Deploy versi baru.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-lg"
              >
                {copiedCode ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    Kode Disalin
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Salin Kode
                  </>
                )}
              </button>
            </div>
            <pre className="max-h-60 overflow-auto custom-scroll p-3 rounded-lg bg-zinc-950 text-zinc-200 font-mono text-[11px] leading-relaxed">
              {APPS_SCRIPT_BRIDGE_CODE}
            </pre>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
          <div
            className="absolute inset-0 bg-black/50"
            onClick={() => !resetting && setResetTarget(null)}
            aria-hidden="true"
          />
          <form
            onSubmit={handleResetPassword}
            role="dialog"
            aria-modal="true"
            aria-label="Reset Password Pengguna"
            className="relative w-full max-w-md bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-4"
          >
            <h2 className="font-display text-base font-bold text-zinc-900 dark:text-zinc-50">
              Reset Password: {resetTarget.username}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Masukkan password sementara baru. Sesi aktif pengguna akan dikeluarkan dan mereka wajib membuat password pribadi saat login berikutnya.
            </p>
            <input
              type="text"
              required
              minLength={5}
              value={resetPasswordVal}
              onChange={(e) => setResetPasswordVal(e.target.value)}
              placeholder="Password sementara baru (min. 5 karakter)"
              className="w-full px-3 py-2 text-sm bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={resetting}
                onClick={() => setResetTarget(null)}
                className="px-3.5 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={resetting}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0F4C45] hover:bg-[#0c3f39] disabled:opacity-50 rounded-lg"
              >
                {resetting ? 'Mereset...' : 'Simpan Reset Password'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete User Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
          <div
            className="absolute inset-0 bg-black/50"
            onClick={() => !deleting && setDeleteTarget(null)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Konfirmasi Hapus Pengguna"
            className="relative w-full max-w-md bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-4"
          >
            <h2 className="font-display text-base font-bold text-zinc-900 dark:text-zinc-50">
              Hapus akun {deleteTarget.username}?
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Pengguna ini tidak akan bisa login lagi sampai dibuatkan akun baru. Riwayat log sebelumnya tetap tersimpan.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800 rounded-lg"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDeleteUser()}
                className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 rounded-lg"
              >
                {deleting ? 'Menghapus...' : 'Ya, Hapus Akun'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clear Logs Confirmation Modal */}
      {clearConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
          <div
            className="absolute inset-0 bg-black/50"
            onClick={() => setClearConfirmOpen(false)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Konfirmasi Bersihkan Log"
            className="relative w-full max-w-md bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-4"
          >
            <h2 className="font-display text-base font-bold text-zinc-900 dark:text-zinc-50">
              Bersihkan seluruh riwayat log akses?
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Tindakan ini akan menghapus catatan log lama dan menyisakan satu catatan bahwa log telah dibersihkan.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setClearConfirmOpen(false)}
                className="px-3.5 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800 rounded-lg"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => void handleClearLogs()}
                className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg"
              >
                Ya, Bersihkan Log
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

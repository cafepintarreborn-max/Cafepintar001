import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Menu,
  RefreshCw,
  Eye,
  EyeOff,
  Sun,
  Moon,
  LogOut,
  AlertCircle,
  ShieldCheck,
} from 'lucide-react';
import type {
  LoadedSpreadsheetData,
  MatrixDrawerState,
  Member,
  MemberUpdateDoc,
  NavSection,
} from '../types/community';
import {
  DEFAULT_SPREADSHEET_ID,
  parseRawTabsToDashboardData,
} from '../lib/sheetsApi';
import {
  ApiError,
  fetchPublicSheetConfig,
  fetchServerSheetData,
  listServerMemberUpdates,
  type AppUser,
} from '../lib/appAuth';
import { saveAppsScriptUrl } from '../lib/appsScriptBridge';
import { Sidebar } from './Sidebar';
import { OverviewView } from './OverviewView';
import { UpaListView } from './UpaListView';
import { PembimbingView } from './PembimbingView';
import { ProgramsView } from './ProgramsView';
import { ReportsView } from './ReportsView';
import { ActivityMatrixView } from './ActivityMatrixView';
import { DirectoryView } from './DirectoryView';
import { PeloporView } from './PeloporView';
import { RegionalView } from './RegionalView';
import { AdminView } from './AdminView';
import { WhatsAppRequestView } from './WhatsAppRequestModal';
import { MemberDetailDrawer, MemberListDrawer } from './MemberDrawer';
import { SpreadsheetSettingsModal } from './SpreadsheetSettingsModal';
import { applyMemberUpdates, getMemberKey } from '../lib/firestoreDb';

interface DashboardLayoutProps {
  appUser: AppUser;
  onSessionExpired: (notice?: string) => void;
  onLogout: () => void;
  directoryOnly?: boolean;
  waUpdateOnly?: boolean;
  initialSpreadsheetId?: string;
}

const SECTION_LABELS: Record<NavSection, string> = {
  overview: 'Ringkasan',
  upa: 'Daftar UPA',
  pembimbing: 'Daftar Pembimbing',
  programs: 'Program Komunitas',
  reports: 'Laporan Kegiatan',
  matrix: 'Matriks Aktivitas',
  directory: 'Direktori Anggota',
  pelopor: 'Anggota Pelopor',
  regional: 'Wilayah & Pembina',
  admin: 'Admin & Log Akses',
};

const SHEET_ID_STORAGE_KEY = 'cafepintar_spreadsheet_id';
const THEME_STORAGE_KEY = 'cafepintar_theme';

export function DashboardLayout({
  appUser,
  onSessionExpired,
  onLogout,
  directoryOnly = false,
  waUpdateOnly = false,
  initialSpreadsheetId,
}: DashboardLayoutProps) {
  const isAdmin = appUser.role === 'admin';
  const lockedToDirectory =
    !waUpdateOnly && (directoryOnly || appUser.accessScope === 'directory');
  const hideSidebar = lockedToDirectory || waUpdateOnly;

  const [activeSection, setActiveSection] = useState<NavSection>(
    lockedToDirectory ? 'directory' : 'overview'
  );
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [privacyMask, setPrivacyMask] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [hasServerBridge, setHasServerBridge] = useState(false);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
    } catch {
      return false;
    }
  });

  const [spreadsheetId, setSpreadsheetId] = useState<string>(() => {
    if (initialSpreadsheetId) return initialSpreadsheetId;
    try {
      return localStorage.getItem(SHEET_ID_STORAGE_KEY) || DEFAULT_SPREADSHEET_ID;
    } catch {
      return DEFAULT_SPREADSHEET_ID;
    }
  });

  const [data, setData] = useState<LoadedSpreadsheetData | null>(null);
  const [memberUpdates, setMemberUpdates] = useState<Map<string, MemberUpdateDoc>>(
    () => new Map()
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [listDrawer, setListDrawer] = useState<MatrixDrawerState | null>(null);
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [cameFromList, setCameFromList] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem(THEME_STORAGE_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // Ignore
    }
  }, [darkMode]);

  const loadMemberUpdates = useCallback(async () => {
    try {
      const map = await listServerMemberUpdates();
      setMemberUpdates(map);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSessionExpired(err.message);
      }
    }
  }, [onSessionExpired]);

  const loadData = useCallback(
    async (targetId: string) => {
      setLoading(true);
      setError(null);
      try {
        const result = await fetchServerSheetData(targetId);
        const parsed = parseRawTabsToDashboardData(
          result.spreadsheetId,
          result.title,
          result.tabs
        );
        setData(parsed);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          onSessionExpired(err.message);
          return;
        }
        setError(
          err instanceof Error
            ? err.message
            : 'Terjadi kendala saat mengambil data dari Google Sheets.'
        );
      } finally {
        setLoading(false);
      }
    },
    [onSessionExpired]
  );

  useEffect(() => {
    void fetchPublicSheetConfig()
      .then((cfg) => {
        setHasServerBridge(cfg.hasAppsScriptBridge);
        if (cfg.appsScriptUrl) {
          saveAppsScriptUrl(cfg.appsScriptUrl);
        }
        if (!initialSpreadsheetId && cfg.defaultSpreadsheetId) {
          setSpreadsheetId(cfg.defaultSpreadsheetId);
        }
      })
      .catch(() => {
        // Non-blocking
      });
  }, [initialSpreadsheetId]);

  useEffect(() => {
    void loadData(spreadsheetId);
  }, [spreadsheetId, loadData]);

  useEffect(() => {
    void loadMemberUpdates();
  }, [loadMemberUpdates]);

  const mergedMembers = useMemo(() => {
    return applyMemberUpdates(data?.members ?? [], memberUpdates);
  }, [data?.members, memberUpdates]);

  const currentSelectedMember = useMemo(() => {
    if (!selectedMember) return null;
    const targetKey = getMemberKey(selectedMember);
    return (
      mergedMembers.find((m) => getMemberKey(m) === targetKey) ?? selectedMember
    );
  }, [selectedMember, mergedMembers]);

  const handleSwitchSpreadsheet = (newId: string) => {
    setSpreadsheetId(newId);
    try {
      localStorage.setItem(SHEET_ID_STORAGE_KEY, newId);
    } catch {
      // Ignore
    }
  };

  const openMemberFromList = (member: Member) => {
    setCameFromList(true);
    setSelectedMember(member);
  };

  const openMemberDirect = (member: Member) => {
    setCameFromList(false);
    setSelectedMember(member);
  };

  const currentUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
  const effectiveSection: NavSection = lockedToDirectory
    ? 'directory'
    : activeSection === 'admin' && !isAdmin
    ? 'overview'
    : activeSection;

  const isAdminView = effectiveSection === 'admin';

  return (
    <div className="min-h-screen flex bg-[#F6F7F8] dark:bg-[#0D1117] text-zinc-900 dark:text-zinc-100">
      {!hideSidebar && (
        <Sidebar
          activeSection={effectiveSection}
          onSelect={setActiveSection}
          open={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          spreadsheetUrl={currentUrl}
          onOpenSettings={() => setSettingsOpen(true)}
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((d) => !d)}
          isAdmin={isAdmin}
        />
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="no-print sticky top-0 z-30 h-16 px-4 sm:px-6 lg:px-8 bg-white/95 dark:bg-[#161B22]/95 backdrop-blur border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {!hideSidebar && (
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="lg:hidden p-2 -ml-2 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-md"
                aria-label="Buka menu navigasi"
              >
                <Menu className="w-5 h-5" />
              </button>
            )}
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-zinc-400 dark:text-zinc-500 hidden sm:inline whitespace-nowrap">
                Cafepintar
              </span>
              <span className="text-zinc-300 dark:text-zinc-700 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                {waUpdateOnly
                  ? 'Permintaan Update WA'
                  : SECTION_LABELS[effectiveSection]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {!isAdminView && (
              <>
                <button
                  type="button"
                  onClick={() => setPrivacyMask((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                    privacyMask
                      ? 'bg-[#0F4C45] text-white border-[#0F4C45] dark:bg-emerald-700 dark:border-emerald-700'
                      : 'bg-white dark:bg-[#0D1117] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                  }`}
                  title="Samarkan No HP dan Email saat presentasi"
                  aria-pressed={privacyMask}
                >
                  {privacyMask ? (
                    <EyeOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span className="hidden md:inline">
                    {privacyMask ? 'Privasi Aktif' : 'Samarkan Kontak'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => void loadData(spreadsheetId)}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#0D1117] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 disabled:opacity-50 transition-colors whitespace-nowrap"
                  title="Muat ulang data terbaru dari Google Sheets"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 shrink-0 ${loading ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span className="hidden sm:inline">Sinkron</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className="p-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#0D1117] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
              aria-label={darkMode ? 'Beralih ke tema terang' : 'Beralih ke tema gelap'}
              title={darkMode ? 'Tema terang' : 'Tema gelap'}
            >
              {darkMode ? (
                <Sun className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            <div className="h-5 w-px bg-zinc-200 dark:bg-zinc-800 mx-1 hidden sm:block" />

            <div className="hidden xl:flex flex-col text-right leading-tight pr-1">
              <span className="text-xs font-medium text-zinc-900 dark:text-zinc-100 max-w-[140px] truncate">
                {appUser.displayName}
              </span>
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400 max-w-[140px] truncate capitalize">
                {appUser.username} · {appUser.role}
              </span>
            </div>

            <button
              type="button"
              onClick={onLogout}
              className="p-2 rounded-lg text-zinc-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              title="Keluar"
              aria-label="Keluar dari aplikasi"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Viewport Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {isAdminView ? (
            <AdminView
              onSheetConfigChanged={(newId) => {
                void fetchPublicSheetConfig()
                  .then((cfg) => setHasServerBridge(cfg.hasAppsScriptBridge))
                  .catch(() => {});
                if (newId) setSpreadsheetId(newId);
                void loadData(newId || spreadsheetId);
              }}
            />
          ) : loading && !data ? (
            <DashboardSkeleton />
          ) : error && !data ? (
            <div className="max-w-xl mx-auto mt-12 bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-8 text-center space-y-4">
              <AlertCircle
                className="w-8 h-8 text-rose-600 dark:text-rose-400 mx-auto"
                aria-hidden="true"
              />
              <h2 className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-50">
                Tidak dapat memuat Google Sheets
              </h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                {error}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => void loadData(spreadsheetId)}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#0F4C45] hover:bg-[#0c3f39] rounded-lg transition-colors"
                >
                  Coba Muat Ulang
                </button>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setActiveSection('admin')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-lg transition-colors"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    Atur di Menu Admin
                  </button>
                )}
              </div>
            </div>
          ) : data && data.members.length === 0 ? (
            <div className="max-w-xl mx-auto mt-12 bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-8 text-center space-y-3">
              <h2 className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-50">
                Spreadsheet berhasil dibuka, namun belum ada baris anggota
              </h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                Pastikan tab data anggota memiliki baris header dan setidaknya satu baris data anggota.
              </p>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="mt-2 px-4 py-2 text-xs font-medium text-white bg-[#0F4C45] hover:bg-[#0c3f39] rounded-lg transition-colors"
              >
                Periksa Tab Spreadsheet
              </button>
            </div>
          ) : data ? (
            <>
              {error && (
                <div
                  role="alert"
                  className="mb-6 px-4 py-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-sm text-amber-900 dark:text-amber-200 flex items-center justify-between gap-4"
                >
                  <span>{error}</span>
                  <button
                    type="button"
                    onClick={() => void loadData(spreadsheetId)}
                    className="text-xs font-semibold underline whitespace-nowrap"
                  >
                    Coba lagi
                  </button>
                </div>
              )}

              {waUpdateOnly ? (
                <WhatsAppRequestView
                  members={mergedMembers}
                  privacyMask={privacyMask}
                  spreadsheetId={spreadsheetId}
                />
              ) : (
                <>
              {effectiveSection === 'overview' && (
                <OverviewView
                  members={mergedMembers}
                  onNavigate={setActiveSection}
                  onOpenDrawer={setListDrawer}
                />
              )}
              {effectiveSection === 'upa' && (
                <UpaListView
                  members={mergedMembers}
                  onOpenDrawer={setListDrawer}
                />
              )}
              {effectiveSection === 'pembimbing' && (
                <PembimbingView
                  members={mergedMembers}
                  onOpenDrawer={setListDrawer}
                />
              )}
              {effectiveSection === 'programs' && (
                <ProgramsView
                  userId={appUser.id}
                  isAdmin={isAdmin}
                  members={mergedMembers}
                  programTabTitle={data.programTabTitle}
                  programHeaders={data.programHeaders}
                  programRows={data.programRows}
                  spreadsheetId={spreadsheetId}
                  onOpenDrawer={setListDrawer}
                />
              )}
              {effectiveSection === 'reports' && (
                <ReportsView
                  userId={appUser.id}
                  isAdmin={isAdmin}
                  members={mergedMembers}
                  reportTabTitle={data.reportTabTitle}
                  reportHeaders={data.reportHeaders}
                  reportRows={data.reportRows}
                  lastSyncedAt={data.lastSyncedAt}
                  onOpenDrawer={setListDrawer}
                />
              )}
              {effectiveSection === 'matrix' && (
                <ActivityMatrixView
                  members={mergedMembers}
                  onOpenDrawer={setListDrawer}
                />
              )}
              {effectiveSection === 'directory' && (
                <DirectoryView
                  members={mergedMembers}
                  privacyMask={privacyMask}
                  onSelectMember={openMemberDirect}
                  spreadsheetId={spreadsheetId}
                  memberTabTitle={data.memberTabTitle}
                  onSheetUpdated={() => void loadData(spreadsheetId)}
                  canManageDirectoryAccess={false}
                />
              )}
              {effectiveSection === 'pelopor' && (
                <PeloporView
                  members={mergedMembers}
                  privacyMask={privacyMask}
                  onSelectMember={openMemberDirect}
                  spreadsheetId={spreadsheetId}
                />
              )}
              {effectiveSection === 'regional' && (
                <RegionalView
                  members={mergedMembers}
                  onOpenDrawer={setListDrawer}
                />
              )}
                </>
              )}
            </>
          ) : null}
        </main>
      </div>

      {/* Drill-down Member List Drawer */}
      <MemberListDrawer
        key={listDrawer ? `${listDrawer.title}-${listDrawer.subtitle}` : 'closed'}
        drawer={selectedMember && cameFromList ? null : listDrawer}
        onClose={() => setListDrawer(null)}
        onSelectMember={openMemberFromList}
        privacyMask={privacyMask}
      />

      {/* Individual Member Detail Drawer */}
      <MemberDetailDrawer
        key={currentSelectedMember ? getMemberKey(currentSelectedMember) : 'none'}
        member={currentSelectedMember}
        onClose={() => {
          setSelectedMember(null);
          setCameFromList(false);
        }}
        onBack={
          cameFromList
            ? () => {
                setSelectedMember(null);
                setCameFromList(false);
              }
            : undefined
        }
        privacyMask={privacyMask}
        spreadsheetId={spreadsheetId}
        memberTabTitle={data?.memberTabTitle}
        hasServerBridge={hasServerBridge}
        onSheetUpdated={() => void loadData(spreadsheetId)}
        onMemberUpdateChanged={() => void loadMemberUpdates()}
      />

      {/* Spreadsheet Settings Modal */}
      <SpreadsheetSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        currentSpreadsheetId={spreadsheetId}
        spreadsheetTitle={data?.title ?? 'Google Sheets Cafepintar'}
        tabs={data?.tabs ?? []}
        onApplySpreadsheet={handleSwitchSpreadsheet}
      />
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6 animate-pulse" aria-label="Memuat data spreadsheet">
      <div className="space-y-2">
        <div className="h-8 w-64 bg-zinc-200 dark:bg-zinc-800 rounded-md" />
        <div className="h-4 w-96 max-w-full bg-zinc-200 dark:bg-zinc-800 rounded-md" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-28 bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 space-y-3"
          >
            <div className="h-3 w-28 bg-zinc-200 dark:bg-zinc-800 rounded" />
            <div className="h-8 w-24 bg-zinc-200 dark:bg-zinc-800 rounded" />
            <div className="h-3 w-36 bg-zinc-200 dark:bg-zinc-800 rounded" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 h-80 bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl" />
        <div className="lg:col-span-7 h-80 bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl" />
      </div>
    </div>
  );
}

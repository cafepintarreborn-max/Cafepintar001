import {
  LayoutDashboard,
  Layers,
  FileBarChart2,
  Grid3X3,
  Users,
  MapPin,
  ExternalLink,
  X,
  Database,
  Building2,
  UserCheck,
  Sun,
  Moon,
  ShieldCheck,
  Award,
} from 'lucide-react';
import type { NavSection } from '../types/community';

interface SidebarProps {
  activeSection: NavSection;
  onSelect: (section: NavSection) => void;
  open: boolean;
  onClose: () => void;
  spreadsheetUrl: string;
  onOpenSettings: () => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  isAdmin: boolean;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: 'Ringkasan', icon: LayoutDashboard },
  { id: 'upa', label: 'Daftar UPA', icon: Building2 },
  { id: 'pembimbing', label: 'Daftar Pembimbing', icon: UserCheck },
  { id: 'programs', label: 'Program Komunitas', icon: Layers },
  { id: 'reports', label: 'Laporan Kegiatan', icon: FileBarChart2 },
  { id: 'matrix', label: 'Matriks Aktivitas', icon: Grid3X3 },
  { id: 'directory', label: 'Direktori Anggota', icon: Users },
  { id: 'pelopor', label: 'Anggota Pelopor', icon: Award },
  { id: 'regional', label: 'Wilayah & Pembina', icon: MapPin },
];

export function Sidebar({
  activeSection,
  onSelect,
  open,
  onClose,
  spreadsheetUrl,
  onOpenSettings,
  darkMode,
  onToggleDarkMode,
  isAdmin,
}: SidebarProps) {
  const handleNav = (id: NavSection) => {
    onSelect(id);
    onClose();
  };

  return (
    <>
      {/* Mobile backdrop */}
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/40 lg:hidden no-print"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={`no-print fixed lg:sticky top-0 left-0 z-50 h-screen w-64 shrink-0 bg-white dark:bg-[#161B22] border-r border-zinc-200 dark:border-zinc-800 flex flex-col transition-transform duration-200 ease-out ${
          open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Brand lockup — clean single wordmark */}
        <div className="h-16 px-6 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => handleNav('overview')}
            className="font-display text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C45] rounded"
          >
            Cafepintar
          </button>
          <button
            type="button"
            onClick={onClose}
            className="lg:hidden p-1.5 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 rounded-md"
            aria-label="Tutup menu navigasi"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav
          aria-label="Navigasi utama"
          className="flex-1 overflow-y-auto px-3 py-5 space-y-1 custom-scroll"
        >
          <p className="px-3 mb-2 text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Menu Utama
          </p>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C45] ${
                  active
                    ? 'bg-[#0F4C45] text-white dark:bg-emerald-700'
                    : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800/70'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-white' : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Bottom Navigation: Tema & Admin (Log Akses) */}
        <div className="px-3 py-3 border-t border-zinc-200 dark:border-zinc-800 space-y-1">
          <button
            type="button"
            onClick={onToggleDarkMode}
            className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 transition-colors"
          >
            {darkMode ? (
              <Sun className="w-4 h-4 shrink-0 text-amber-400" aria-hidden="true" />
            ) : (
              <Moon className="w-4 h-4 shrink-0 text-zinc-500" aria-hidden="true" />
            )}
            <span className="truncate">
              Tema: {darkMode ? 'Gelap' : 'Terang'}
            </span>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => handleNav('admin')}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C45] ${
                activeSection === 'admin'
                  ? 'bg-[#0F4C45] text-white dark:bg-emerald-700'
                  : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800/70'
              }`}
            >
              <ShieldCheck
                className={`w-4 h-4 shrink-0 ${
                  activeSection === 'admin'
                    ? 'text-white'
                    : 'text-[#0F4C45] dark:text-emerald-400'
                }`}
                aria-hidden="true"
              />
              <span className="truncate">Admin & Log Akses</span>
            </button>
          )}
        </div>

        {/* Source Spreadsheet Actions */}
        <div className="p-4 border-t border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenSettings}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-md transition-colors whitespace-nowrap"
            >
              <Database className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Sumber Data
            </button>
            <a
              href={spreadsheetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center p-2 text-zinc-600 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-md transition-colors"
              title="Buka Google Sheets"
              aria-label="Buka Google Sheets di tab baru"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>
      </aside>
    </>
  );
}

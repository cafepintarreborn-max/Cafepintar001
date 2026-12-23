import { useState } from 'react';
import { X, ExternalLink, RotateCcw } from 'lucide-react';
import type { SheetTabInfo } from '../types/community';
import {
  DEFAULT_SPREADSHEET_ID,
  extractSpreadsheetId,
} from '../lib/sheetsApi';

interface SpreadsheetSettingsModalProps {
  open: boolean;
  onClose: () => void;
  currentSpreadsheetId: string;
  spreadsheetTitle: string;
  tabs: SheetTabInfo[];
  onApplySpreadsheet: (newId: string) => void;
}

export function SpreadsheetSettingsModal({
  open,
  onClose,
  currentSpreadsheetId,
  spreadsheetTitle,
  tabs,
  onApplySpreadsheet,
}: SpreadsheetSettingsModalProps) {
  const [input, setInput] = useState(
    `https://docs.google.com/spreadsheets/d/${currentSpreadsheetId}/edit`
  );
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const id = extractSpreadsheetId(input);
    if (!id) {
      setError('Tautan atau ID Google Sheets tidak valid.');
      return;
    }
    setError(null);
    onApplySpreadsheet(id);
    onClose();
  };

  const handleReset = () => {
    setInput(
      `https://docs.google.com/spreadsheets/d/${DEFAULT_SPREADSHEET_ID}/edit`
    );
    setError(null);
    onApplySpreadsheet(DEFAULT_SPREADSHEET_ID);
    onClose();
  };

  const typeLabel: Record<SheetTabInfo['detectedType'], string> = {
    members: 'Data Anggota',
    programs: 'Program Komunitas',
    reports: 'Report Kegiatan',
    other: 'Tab Tambahan',
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
      <div
        className="absolute inset-0 bg-black/40"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Pengaturan Sumber Google Sheets"
        className="relative w-full max-w-xl bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4">
          <h2 className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-50">
            Sumber Data Google Sheets
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 rounded-md"
            aria-label="Tutup dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          <div>
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Spreadsheet Aktif
              </p>
              <a
                href={`https://docs.google.com/spreadsheets/d/${currentSpreadsheetId}/edit`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#0F4C45] dark:text-emerald-400 hover:underline"
              >
                Buka di Google Sheets
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            </div>
            <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 mt-1">
              {spreadsheetTitle}
            </p>
          </div>

          {/* Tabs discovered */}
          <div>
            <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-2">
              Tab Terdeteksi ({tabs.length})
            </p>
            <div className="border border-zinc-200 dark:border-zinc-800 rounded-lg divide-y divide-zinc-100 dark:divide-zinc-800 max-h-48 overflow-y-auto custom-scroll">
              {tabs.map((tab) => (
                <div
                  key={tab.sheetId}
                  className="px-4 py-2.5 flex items-center justify-between gap-4 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                      {tab.title}
                    </p>
                    <p className="text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                      {typeLabel[tab.detectedType]} · {tab.headers.length} kolom
                    </p>
                  </div>
                  <span className="font-mono text-zinc-600 dark:text-zinc-300 tabular-nums shrink-0">
                    {tab.dataRowCount.toLocaleString('id-ID')} baris
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Switch URL form */}
          <form onSubmit={handleSubmit} className="space-y-3">
            <label className="block">
              <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Ganti Tautan atau ID Spreadsheet
              </span>
              <input
                type="text"
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  setError(null);
                }}
                placeholder="https://docs.google.com/spreadsheets/d/..."
                className="mt-1.5 w-full px-3 py-2 text-sm bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
              />
            </label>
            {error && (
              <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Gunakan Default Cafepintar
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-lg transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-[#0F4C45] hover:bg-[#0c3f39] rounded-lg transition-colors"
                >
                  Terapkan & Muat
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

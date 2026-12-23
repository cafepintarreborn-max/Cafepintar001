import { Download, FileSpreadsheet, FileText } from 'lucide-react';

interface ExportButtonsProps {
  onCsv: () => void;
  onExcel: () => void;
  onPdf: () => void;
  compact?: boolean;
}

export function ExportButtons({
  onCsv,
  onExcel,
  onPdf,
  compact = false,
}: ExportButtonsProps) {
  const baseBtn = compact
    ? 'inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0'
    : 'inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0';

  return (
    <div
      className="no-print inline-flex items-center rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#161B22] divide-x divide-zinc-200 dark:divide-zinc-700 overflow-hidden shrink-0"
      role="group"
      aria-label="Opsi unduh data"
    >
      <button
        type="button"
        onClick={onCsv}
        title="Unduh sebagai CSV"
        className={`${baseBtn} text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>CSV</span>
      </button>
      <button
        type="button"
        onClick={onExcel}
        title="Unduh sebagai Excel (.xlsx)"
        className={`${baseBtn} text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40`}
      >
        <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Excel</span>
      </button>
      <button
        type="button"
        onClick={onPdf}
        title="Unduh sebagai PDF (.pdf)"
        className={`${baseBtn} text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40`}
      >
        <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>PDF</span>
      </button>
    </div>
  );
}

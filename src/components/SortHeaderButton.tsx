import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';

interface SortHeaderButtonProps {
  label: string;
  active: boolean;
  dir: 'asc' | 'desc';
  onClick: () => void;
  align?: 'left' | 'right';
}

export function SortHeaderButton({
  label,
  active,
  dir,
  onClick,
  align = 'left',
}: SortHeaderButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1 whitespace-nowrap hover:text-zinc-900 dark:hover:text-zinc-50 transition-colors ${
        align === 'right' ? 'flex-row-reverse' : ''
      } ${active ? 'text-[#0F4C45] dark:text-emerald-400 font-semibold' : ''}`}
      title={`Urutkan berdasarkan ${label}`}
    >
      <span>{label}</span>
      {active ? (
        dir === 'asc' ? (
          <ArrowUp className="w-3 h-3 shrink-0" aria-hidden="true" />
        ) : (
          <ArrowDown className="w-3 h-3 shrink-0" aria-hidden="true" />
        )
      ) : (
        <ArrowUpDown className="w-3 h-3 shrink-0 opacity-50" aria-hidden="true" />
      )}
    </button>
  );
}

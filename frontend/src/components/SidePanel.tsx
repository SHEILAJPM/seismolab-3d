import { motion } from 'framer-motion';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { ReactNode } from 'react';
import { useApp } from '../store/app';
import { panelVariants } from '../design/tokens';

/**
 * Panel flotante: lateral en escritorio, hoja inferior plegable en móvil.
 */
export function SidePanel({ children, side = 'left', width = 400, label }: { children: ReactNode; side?: 'left' | 'right'; width?: number; label: string }) {
  const open = useApp((s) => s.mobileSheetOpen);
  const setOpen = useApp((s) => s.setMobileSheetOpen);
  return (
    <motion.aside
      aria-label={label}
      variants={panelVariants}
      initial="hidden"
      animate="show"
      exit="exit"
      custom={1}
      style={{ ['--w' as string]: `${width}px` }}
      className={`glass pointer-events-auto fixed z-20 flex flex-col overflow-hidden
        max-md:inset-x-0 max-md:bottom-0 max-md:rounded-b-none max-md:transition-[max-height] max-md:duration-300 ${open ? 'max-md:max-h-[52vh]' : 'max-md:max-h-[56px]'}
        md:top-[84px] md:bottom-4 md:w-[var(--w)] ${side === 'left' ? 'md:left-4' : 'md:right-4'}`}
    >
      <button
        className="flex w-full items-center justify-center gap-1 py-2 text-[12px] font-medium text-muted md:hidden"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label={open ? 'Contraer panel' : 'Expandir panel'}
      >
        <span className="h-1 w-10 rounded-full bg-[#C9D3DC]" />
        {open ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
      </button>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-4 pb-4 md:pt-4">{children}</div>
    </motion.aside>
  );
}

import type { Channel } from '../api/schemas';
import { useApp } from '../store/app';
import { channelLabel } from '../lib/format';

/** Canales que el backend admite para el registro activo (Z/N/E o "recorded"). */
export function ChannelPicker({ channels, className = '' }: { channels: Channel[]; className?: string }) {
  const active = useApp((s) => s.active);
  const selectRecord = useApp((s) => s.selectRecord);
  if (!active || channels.length < 2) return null;
  return (
    <div role="radiogroup" aria-label="Canal del registro" className={`flex gap-1 rounded-xl bg-[#E9EEF3] p-1 ${className}`}>
      {channels.map((c) => {
        const on = active.channel === c;
        return (
          <button
            key={c}
            role="radio"
            aria-checked={on}
            title={channelLabel(c)}
            onClick={() => selectRecord(active.record_id, c)}
            className={`num flex-1 rounded-lg py-1 text-[12px] font-semibold transition-all active:scale-[0.97] ${on ? 'bg-white text-ink shadow-sm' : 'text-muted hover:text-ink'}`}
          >
            {c}
          </button>
        );
      })}
    </div>
  );
}

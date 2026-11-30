import { type BadgeStatus, cn, statusColorVar } from '@mailsink/ui'
import type { CSSProperties } from 'react'
import { Count } from '../shell/count'

// One facet chip of the inbox filter bar (#39): a status, or a schedule state (D323), in
// its badge color, with its count over the whole inbox.
export function FilterChip({
  value,
  active,
  count,
  onToggle,
}: Readonly<{ value: BadgeStatus; active: boolean; count?: number; onToggle: () => void }>) {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={value}
      onClick={onToggle}
      style={{ '--status': statusColorVar(value) } as CSSProperties}
      className={cn(
        'inline-flex h-[22px] cursor-pointer items-center gap-1.5 rounded-sm border px-[9px] font-mono text-badge font-medium outline-none transition-colors duration-fast ease-ms focus-visible:focus-ring',
        active
          ? 'border-(--status) bg-[color-mix(in_oklch,var(--status)_14%,transparent)] text-(--status)'
          : 'border-ms-border-strong text-ms-text-muted hover:bg-ms-hover',
      )}
    >
      <span aria-hidden className="size-1.5 rounded-full bg-(--status)" />
      {value}
      <Count value={count} />
    </button>
  )
}

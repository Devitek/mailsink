import { Combobox as ComboboxPrimitive } from '@base-ui/react/combobox'
import type { ReactNode } from 'react'
import { cn } from '../lib/cn'
import { inputVariants } from './input'

// Searchable single choice among many strings (the Brevo time zone, D290): an input of the
// form fields that filters the list as one types, the panel popup of the Select with a
// check on the chosen item. Texts come translated from the app.

export type ComboboxProps = {
  /** Every choice; the input filters them (case-insensitive substring). */
  options: readonly string[]
  value: string | null
  onValueChange: (value: string) => void
  /** Shown in the popup when nothing matches the typed text. */
  empty: ReactNode
  onBlur?: () => void
  placeholder?: string
  name?: string
  id?: string
  'aria-label'?: string
  'aria-labelledby'?: string
  'aria-describedby'?: string
  'aria-invalid'?: boolean
  mono?: boolean
  disabled?: boolean
  className?: string
}

export function Combobox({
  options,
  value,
  onValueChange,
  empty,
  onBlur,
  placeholder,
  name,
  mono = false,
  disabled,
  className,
  ...aria
}: ComboboxProps) {
  return (
    <ComboboxPrimitive.Root
      items={options}
      value={value}
      name={name}
      disabled={disabled}
      onValueChange={(next) => {
        if (typeof next === 'string') onValueChange(next)
      }}
    >
      <ComboboxPrimitive.Input
        data-slot="combobox-input"
        placeholder={placeholder}
        onBlur={onBlur}
        autoComplete="off"
        spellCheck={false}
        className={cn(inputVariants(), mono && 'font-mono', className)}
        {...aria}
      />
      <ComboboxPrimitive.Portal>
        <ComboboxPrimitive.Positioner sideOffset={4} className="z-50">
          <ComboboxPrimitive.Popup className="max-h-[min(320px,var(--available-height))] w-[var(--anchor-width)] max-w-[var(--available-width)] overflow-auto rounded-lg border border-ms-border-strong bg-ms-panel p-1 text-ms-text shadow-popover outline-none transition-[transform,opacity] duration-fast ease-ms data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0">
            <ComboboxPrimitive.Empty className="px-2.5 py-2 text-xs text-ms-text-faint empty:hidden">
              {empty}
            </ComboboxPrimitive.Empty>
            <ComboboxPrimitive.List className="outline-none">
              {(option: string) => (
                <ComboboxPrimitive.Item
                  key={option}
                  value={option}
                  className="flex min-h-[30px] cursor-pointer items-center gap-2.5 rounded-sm px-2.5 text-xs outline-none select-none data-highlighted:bg-ms-hover"
                >
                  <span aria-hidden className="w-3 text-ms-accent-text">
                    <ComboboxPrimitive.ItemIndicator>✓</ComboboxPrimitive.ItemIndicator>
                  </span>
                  <span className={cn('flex-1', mono && 'font-mono')}>{option}</span>
                </ComboboxPrimitive.Item>
              )}
            </ComboboxPrimitive.List>
          </ComboboxPrimitive.Popup>
        </ComboboxPrimitive.Positioner>
      </ComboboxPrimitive.Portal>
    </ComboboxPrimitive.Root>
  )
}

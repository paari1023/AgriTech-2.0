'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

export type DropdownOption = {
  value: string;
  label: string;
  disabled?: boolean;
};

export type DropdownProps = {
  id?: string;
  name?: string;
  value: string;
  onChange: (value: string) => void;
  options: DropdownOption[];
  placeholder?: string;
  disabled?: boolean;
  hasError?: boolean;
  fullWidth?: boolean;
  className?: string;
  'aria-label'?: string;
};

export function Dropdown({
  id,
  name,
  value,
  onChange,
  options,
  placeholder = 'Select an option',
  disabled = false,
  hasError = false,
  fullWidth = false,
  className,
  'aria-label': ariaLabel,
}: DropdownProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const selected = options.find((opt) => opt.value === value);

  useEffect(() => {
    if (!open) return;
    function handleOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  return (
    <div
      ref={containerRef}
      className={cn(
        'relative',
        fullWidth
          ? 'block w-full min-w-0'
          : 'inline-block w-full min-w-0 sm:w-auto sm:min-w-[200px]',
        className,
      )}
    >
      {name ? <input type="hidden" name={name} value={value} /> : null}
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        data-invalid={hasError || undefined}
        aria-label={ariaLabel}
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          'flex h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-md border bg-[#fffdf8] px-3 text-left text-[13px] font-medium text-[#093b18] transition-colors',
          hasError
            ? 'border-[#9c3822] focus-visible:border-[#9c3822] focus-visible:ring-2 focus-visible:ring-[#9c3822]/25'
            : 'border-[#093b18]/20 hover:border-[#093b18] hover:bg-[#f3efe3] focus-visible:border-[#71ac1a] focus-visible:ring-2 focus-visible:ring-[#71ac1a]/30',
          'focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-[#f3efe3] disabled:opacity-60',
        )}
      >
        <span className="truncate">{selected ? selected.label : placeholder}</span>
        <ChevronDown
          size={15}
          aria-hidden="true"
          className={cn('shrink-0 text-[#093b18]/70 transition-transform', open && 'rotate-180')}
        />
      </button>

      {open ? (
        <ul
          role="listbox"
          className="absolute left-0 z-50 m-0 mt-1 max-h-60 w-full min-w-full list-none overflow-y-auto rounded-md border border-[#093b18]/15 bg-white p-1 shadow-lg sm:w-max"
        >
          {options.map((option) => {
            const isSelected = option.value === value;
            return (
              <li
                key={option.value}
                role="option"
                aria-selected={isSelected}
                aria-disabled={option.disabled || undefined}
              >
                <button
                  type="button"
                  disabled={option.disabled}
                  onClick={() => {
                    if (option.disabled) return;
                    onChange(option.value);
                    setOpen(false);
                  }}
                  className={cn(
                    'flex w-full cursor-pointer items-center justify-between gap-3 rounded border-0 bg-white px-3 py-2 text-left text-[13px] transition-colors hover:bg-[#edf5e1] hover:text-[#093b18] disabled:cursor-not-allowed disabled:opacity-50',
                    isSelected ? 'font-semibold text-[#093b18]' : 'font-medium text-[#364538]',
                  )}
                >
                  <span className="truncate sm:whitespace-nowrap">{option.label}</span>
                  {isSelected ? (
                    <Check size={14} aria-hidden="true" className="shrink-0 text-[#093b18]" />
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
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
  errorMessage?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyMessage?: string;
  leadingIcon?: ReactNode;
  fullWidth?: boolean;
  className?: string;
  'aria-label'?: string;
  'aria-labelledby'?: string;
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
  errorMessage,
  searchable = false,
  searchPlaceholder = 'Search options…',
  emptyMessage = 'No matching options',
  leadingIcon,
  fullWidth = false,
  className,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
}: DropdownProps) {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const invalid = hasError || Boolean(errorMessage);
  const selected = options.find((opt) => opt.value === value);

  const filteredOptions = useMemo(() => {
    if (!searchable || !searchQuery.trim()) return options;
    const term = searchQuery.trim().toLowerCase();
    return options.filter((opt) => opt.label.toLowerCase().includes(term));
  }, [options, searchable, searchQuery]);

  function closeMenu(returnFocus = false) {
    setOpen(false);
    setSearchQuery('');
    if (returnFocus) {
      triggerRef.current?.focus();
    }
  }

  useEffect(() => {
    if (!open) return;
    if (searchable) {
      window.setTimeout(() => searchInputRef.current?.focus(), 0);
    }
    function handleOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        closeMenu(false);
      }
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        closeMenu(true);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open, searchable]);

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
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        data-invalid={invalid || undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        onClick={() => {
          if (open) {
            closeMenu(false);
          } else {
            setSearchQuery('');
            setOpen(true);
          }
        }}
        className={cn(
          'flex h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-xl border bg-[#fffefa] px-3 text-left text-[13px] font-medium text-[#093b18] transition-colors',
          invalid
            ? 'border-[#9c3822] focus-visible:border-[#9c3822] focus-visible:ring-2 focus-visible:ring-[#9c3822]/25'
            : 'border-[#093b18]/20 hover:border-[#093b18] hover:bg-[#f3efe3] focus-visible:border-[#71ac1a] focus-visible:ring-2 focus-visible:ring-[#71ac1a]/30',
          'focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-[#f3efe3] disabled:opacity-60',
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          {leadingIcon ? (
            <span className="shrink-0 text-[#536454]" aria-hidden="true">
              {leadingIcon}
            </span>
          ) : null}
          <span className={cn('truncate', !selected && 'text-[#6e756f]')}>
            {selected ? selected.label : placeholder}
          </span>
        </span>
        <ChevronDown
          size={15}
          aria-hidden="true"
          className={cn('shrink-0 text-[#093b18]/70 transition-transform', open && 'rotate-180')}
        />
      </button>

      {open ? (
        <div className="absolute left-0 z-50 mt-1 w-full min-w-[200px] overflow-hidden rounded-xl border border-[#093b18]/15 bg-white shadow-lg">
          {searchable ? (
            <div className="flex items-center gap-2 border-b border-[#093b18]/10 px-2.5 py-2">
              <Search size={14} className="shrink-0 text-[#6e756f]" aria-hidden="true" />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                className="w-full min-w-0 border-0 bg-transparent text-[13px] text-[#093b18] outline-none placeholder:text-[#879087]"
              />
            </div>
          ) : null}
          <ul role="listbox" className="m-0 max-h-60 w-full list-none overflow-y-auto p-1">
            {filteredOptions.length === 0 ? (
              <li className="px-3 py-2.5 text-center text-[12.5px] text-[#6e756f]">
                {emptyMessage}
              </li>
            ) : (
              filteredOptions.map((option) => {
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
                        closeMenu(true);
                      }}
                      className={cn(
                        'flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg border-0 bg-white px-3 py-2 text-left text-[13px] transition-colors hover:bg-[#edf5e1] hover:text-[#093b18] disabled:cursor-not-allowed disabled:opacity-50',
                        isSelected ? 'font-semibold text-[#093b18]' : 'font-medium text-[#364538]',
                      )}
                    >
                      <span className="truncate">{option.label}</span>
                      {isSelected ? (
                        <Check size={14} aria-hidden="true" className="shrink-0 text-[#093b18]" />
                      ) : null}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      ) : null}

      {errorMessage ? (
        <p role="alert" className="mt-1 text-xs font-medium text-[#9c3822]">
          {errorMessage}
        </p>
      ) : null}
    </div>
  );
}

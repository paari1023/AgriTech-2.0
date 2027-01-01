'use client';

import { Camera, Trash2 } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { cn } from '@/lib/utils';
import {
  ACCEPTED_AVATAR_TYPES,
  getUserInitials,
  readFileAsDataUrl,
  validateAvatarFile,
} from '../../profile-schema';

export type ProfileAvatarProps = {
  name: string;
  avatarUrl?: string | null;
  size?: 'sm' | 'md' | 'lg';
  editable?: boolean;
  onChange?: (dataUrl: string | null, file: File | null) => void | Promise<void>;
  onError?: (message: string) => void;
  className?: string;
};

const sizeClasses: Record<NonNullable<ProfileAvatarProps['size']>, string> = {
  sm: 'h-10 w-10 text-sm',
  md: 'h-16 w-16 text-lg',
  lg: 'h-24 w-24 text-2xl sm:h-28 sm:w-28 sm:text-3xl',
};

export function ProfileAvatar({
  name,
  avatarUrl,
  size = 'lg',
  editable = false,
  onChange,
  onError,
  className,
}: ProfileAvatarProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function handleFileSelect(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !onChange) return;

    const validationError = validateAvatarFile(file);
    if (validationError) {
      onError?.(validationError);
      return;
    }

    setBusy(true);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      await onChange(dataUrl, file);
    } catch (problem) {
      onError?.(problem instanceof Error ? problem.message : 'Could not update profile picture.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove() {
    if (!onChange) return;
    setBusy(true);
    try {
      await onChange(null, null);
    } catch (problem) {
      onError?.(problem instanceof Error ? problem.message : 'Could not remove profile picture.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={cn('relative inline-flex shrink-0 flex-col items-center gap-2', className)}>
      <div
        className={cn(
          'relative flex items-center justify-center overflow-hidden rounded-full border-4 border-[#fffdf5] bg-[#d8e9b6] font-semibold tracking-tight text-[#093B18] shadow-sm',
          sizeClasses[size],
        )}
      >
        {avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={avatarUrl}
            alt={`${name}'s profile picture`}
            className="h-full w-full object-cover"
          />
        ) : (
          <span aria-hidden="true">{getUserInitials(name)}</span>
        )}
        {editable ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
            aria-label={avatarUrl ? 'Change profile picture' : 'Upload profile picture'}
            className="absolute bottom-0 right-0 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border-2 border-[#fffdf5] bg-[#093B18] text-[#FBFAF4] shadow-sm transition-colors hover:bg-[#0d5022] disabled:opacity-60"
          >
            <Camera size={14} aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {editable ? (
        <>
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPTED_AVATAR_TYPES.join(',')}
            className="sr-only"
            aria-label="Choose profile picture file"
            onChange={(event) => void handleFileSelect(event)}
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => inputRef.current?.click()}
              className="cursor-pointer text-xs font-medium text-[#093B18] underline decoration-[#71AC1A] underline-offset-2 transition-colors hover:text-[#0d5022] disabled:opacity-50"
            >
              {busy ? 'Updating…' : avatarUrl ? 'Change photo' : 'Upload photo'}
            </button>
            {avatarUrl ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRemove()}
                aria-label="Remove profile picture"
                className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-[#a32018] transition-colors hover:text-[#7a1610] disabled:opacity-50"
              >
                <Trash2 size={12} aria-hidden="true" />
                Remove
              </button>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}

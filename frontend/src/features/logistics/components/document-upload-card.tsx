'use client';

import { useRef, useState, useSyncExternalStore } from 'react';
import { Camera, ExternalLink, FileText, Trash2, Upload } from 'lucide-react';
import { clsx } from 'clsx';
import { getErrorMessage } from '@/lib/format';
import { colomboTodayISO, isLicenceExpired } from '../constants';

export const MAX_DOC_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'application/pdf']);

export type UploadedDocItem = {
  id: string;
  documentType: string;
  fileName: string;
  status: string;
  rejectionReason?: string;
  expiryDate?: string | null;
};

type DocumentUploadCardProps = {
  documentType: string;
  label: string;
  description?: string;
  existing?: UploadedDocItem | null;
  requireExpiry?: boolean;
  expiryRequired?: boolean;
  onUpload: (file: File, expiryDate?: string) => Promise<void>;
  onView: (docId: string) => Promise<string>;
  onDelete?: (docId: string) => Promise<void>;
};

export function DocumentUploadCard({
  documentType,
  label,
  description,
  existing,
  requireExpiry = false,
  expiryRequired = false,
  onUpload,
  onView,
  onDelete,
}: DocumentUploadCardProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const isTouchDevice = useSyncExternalStore(
    () => () => {},
    () =>
      (typeof window !== 'undefined' &&
        (window.matchMedia?.('(pointer: coarse)').matches ?? false)) ||
      (typeof navigator !== 'undefined' && (navigator.maxTouchPoints ?? 0) > 0),
    () => false,
  );
  const [expiryDate, setExpiryDate] = useState(existing?.expiryDate ?? '');
  const [uploading, setUploading] = useState(false);
  const [viewing, setViewing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [lastFile, setLastFile] = useState<File | null>(null);

  async function processFile(file: File) {
    setError('');
    setNotice('');
    const isHeic =
      file.type === 'image/heic' || file.type === 'image/heif' || /\.(heic|heif)$/i.test(file.name);
    if (isHeic) {
      setError(
        'HEIC photos are not supported yet. Please select a JPG/PNG photo or set your camera format to Most Compatible.',
      );
      return;
    }
    if (!ALLOWED_MIME.has(file.type)) {
      setError('Only JPG, PNG, and PDF files are allowed.');
      return;
    }
    if (file.size === 0) {
      setError('Selected file is empty.');
      return;
    }
    if (file.size > MAX_DOC_BYTES) {
      setError('File exceeds the 5 MB size limit.');
      return;
    }
    if (requireExpiry) {
      const trimmedExpiry = expiryDate.trim();
      if (expiryRequired && !trimmedExpiry) {
        setError('Expiry date is required for this document.');
        return;
      }
      if (trimmedExpiry && isLicenceExpired(trimmedExpiry)) {
        setError('Expiry date cannot be in the past.');
        return;
      }
    }
    setLastFile(file);
    setUploading(true);
    try {
      await onUpload(file, requireExpiry ? expiryDate || undefined : undefined);
      setNotice('Document uploaded and submitted for review.');
      setLastFile(null);
    } catch (problem) {
      setError(getErrorMessage(problem, 'Upload failed. Please retry.'));
    } finally {
      setUploading(false);
    }
  }

  async function handleView() {
    if (!existing) return;
    setError('');
    setViewing(true);
    // Open tab synchronously on user tap so mobile popup blockers do not block it
    const popup = typeof window !== 'undefined' ? window.open('about:blank', '_blank') : null;
    if (popup) {
      popup.opener = null;
    }
    try {
      const signedUrl = await onView(existing.id);
      if (signedUrl) {
        if (popup) {
          popup.location.href = signedUrl;
        } else if (typeof window !== 'undefined') {
          window.open(signedUrl, '_blank', 'noopener,noreferrer');
        }
      } else {
        popup?.close();
      }
    } catch (problem) {
      popup?.close();
      setError(getErrorMessage(problem, 'Unable to open document.'));
    } finally {
      setViewing(false);
    }
  }

  async function handleDelete() {
    if (!existing || !onDelete) return;
    setError('');
    setNotice('');
    setDeleting(true);
    try {
      await onDelete(existing.id);
      setConfirmRemove(false);
      setNotice('Document removed.');
    } catch (problem) {
      setError(getErrorMessage(problem, 'Unable to remove document.'));
    } finally {
      setDeleting(false);
    }
  }

  const status = (existing?.status ?? '').toLowerCase();
  const statusLabel = !existing
    ? 'Not uploaded'
    : status === 'verified'
      ? 'Verified'
      : status === 'rejected'
        ? 'Rejected'
        : 'Pending review';

  return (
    <div
      className="drv-doc-card"
      style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: 10,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, minWidth: 0 }}>
          <FileText size={18} color="#5f6f62" aria-hidden="true" style={{ marginTop: 2 }} />
          <div style={{ minWidth: 0 }}>
            <strong style={{ display: 'block', fontSize: 13.5 }}>{label}</strong>
            {description ? (
              <span style={{ display: 'block', fontSize: 12, color: '#5f6f62' }}>
                {description}
              </span>
            ) : null}
            {existing ? (
              <span
                style={{
                  display: 'block',
                  fontSize: 11.5,
                  color: '#4c5e50',
                  marginTop: 2,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {existing.fileName}
                {existing.expiryDate ? ` · Expires ${existing.expiryDate}` : ''}
              </span>
            ) : null}
          </div>
        </div>
        <span
          className={clsx(
            'drv-pill',
            status === 'verified' ? 'green' : status === 'rejected' ? 'danger' : 'amber',
          )}
        >
          {statusLabel}
        </span>
      </div>

      {existing?.rejectionReason ? (
        <div className="drv-alert error" role="alert" style={{ margin: 0, fontSize: 12 }}>
          <strong>Rejection reason:</strong> {existing.rejectionReason}
        </div>
      ) : null}

      {requireExpiry ? (
        <div className="drv-field" style={{ maxWidth: 220 }}>
          <label htmlFor={`doc-expiry-${documentType}`} style={{ fontSize: 12 }}>
            {expiryRequired ? 'Expiry date *' : 'Expiry date (optional)'}
          </label>
          <input
            id={`doc-expiry-${documentType}`}
            type="date"
            min={colomboTodayISO()}
            className="drv-input"
            value={expiryDate}
            onChange={(event) => setExpiryDate(event.target.value)}
            disabled={uploading}
          />
        </div>
      ) : null}

      {error ? (
        <div className="drv-alert error" role="alert" style={{ margin: 0, fontSize: 12 }}>
          <span>{error}</span>
          {lastFile ? (
            <button
              type="button"
              className="drv-btn-link"
              disabled={uploading}
              onClick={() => void processFile(lastFile)}
            >
              Retry
            </button>
          ) : null}
        </div>
      ) : null}

      {notice ? (
        <div className="drv-alert success" role="status" style={{ margin: 0, fontSize: 12 }}>
          {notice}
        </div>
      ) : null}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,application/pdf"
          aria-label={`Upload ${label}`}
          style={{ display: 'none' }}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) {
              void processFile(file);
            }
          }}
        />
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          aria-label={`Take photo of ${label}`}
          style={{ display: 'none' }}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) {
              void processFile(file);
            }
          }}
        />
        <button
          type="button"
          className="drv-btn-outline"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
        >
          <Upload size={14} aria-hidden="true" />
          <span>{uploading ? 'Uploading...' : existing ? 'Replace' : 'Upload File'}</span>
        </button>
        {isTouchDevice ? (
          <button
            type="button"
            className="drv-btn-outline"
            disabled={uploading}
            onClick={() => cameraRef.current?.click()}
          >
            <Camera size={14} aria-hidden="true" />
            <span>Take Photo</span>
          </button>
        ) : null}

        {existing ? (
          <button
            type="button"
            className="drv-btn-outline"
            disabled={viewing}
            onClick={() => void handleView()}
          >
            <ExternalLink size={14} aria-hidden="true" />
            <span>{viewing ? 'Opening...' : 'View'}</span>
          </button>
        ) : null}

        {existing && onDelete && status !== 'verified' && !confirmRemove ? (
          <button
            type="button"
            className="drv-btn-outline"
            disabled={deleting}
            onClick={() => setConfirmRemove(true)}
          >
            <Trash2 size={14} aria-hidden="true" />
            <span>Remove</span>
          </button>
        ) : null}
      </div>

      {confirmRemove ? (
        <div className="drv-alert info" role="status" style={{ margin: 0, fontSize: 12 }}>
          <span>Remove this document permanently?</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="drv-btn-primary"
              disabled={deleting}
              onClick={() => void handleDelete()}
            >
              {deleting ? 'Removing...' : 'Confirm Remove'}
            </button>
            <button
              type="button"
              className="drv-btn-outline"
              disabled={deleting}
              onClick={() => setConfirmRemove(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

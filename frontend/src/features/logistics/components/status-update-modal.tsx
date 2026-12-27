'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { getErrorMessage } from '@/lib/format';
import { deliveryStatusLabel, nextStatusesForDelivery } from '../constants';
import { deliveryStatusUpdateSchema } from '../schemas';
import { useUpdateDeliveryStatus } from '../api/hooks';
import { useModalHistory } from '../hooks/use-modal-history';

type StatusUpdateModalProps = {
  deliveryId: string;
  shipmentCode: string;
  currentStatus: string;
  defaultQty?: number;
  onClose: () => void;
  onUpdated: (nextStatus: string) => void;
};

export function StatusUpdateModal({
  deliveryId,
  shipmentCode,
  currentStatus,
  defaultQty,
  onClose,
  onUpdated,
}: StatusUpdateModalProps) {
  const options = nextStatusesForDelivery(currentStatus);
  const [status, setStatus] = useState<'in_transit' | 'arrived' | 'completed'>(
    options[0]?.value ?? 'in_transit',
  );
  const [receivedQty, setReceivedQty] = useState(defaultQty ? String(defaultQty) : '');
  const [note, setNote] = useState('');
  const updateMutation = useUpdateDeliveryStatus();
  const [error, setError] = useState('');
  const submitting = updateMutation.isPending;
  const modalRef = useRef<HTMLDivElement>(null);
  useModalHistory(true, submitting, onClose);

  const handleClose = useCallback(() => {
    if (submitting) return;
    if (typeof window !== 'undefined') {
      const state = window.history.state as { logisticsModal?: boolean } | null;
      if (state?.logisticsModal) {
        window.history.back();
        return;
      }
    }
    onClose();
  }, [submitting, onClose]);

  useEffect(() => {
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const modal = modalRef.current;
    const focusables = modal?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), select:not([disabled]), textarea:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    focusables?.[0]?.focus();

    return () => {
      previousFocus?.focus();
    };
  }, []);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (!submitting) {
          event.preventDefault();
          handleClose();
        }
        return;
      }
      if (event.key === 'Tab' && modalRef.current) {
        const items = Array.from(
          modalRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), select:not([disabled]), textarea:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        );
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [submitting, handleClose]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const parsed = deliveryStatusUpdateSchema.safeParse({ status, receivedQty, note });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please check the status update details.');
      return;
    }

    let parsedQty: number | undefined;
    if (status === 'completed' && receivedQty.trim() !== '') {
      const num = Number(receivedQty);
      if (!Number.isFinite(num) || num <= 0) {
        setError('Delivered quantity must be a positive number.');
        return;
      }
      parsedQty = num;
    }

    try {
      const response = await updateMutation.mutateAsync({
        deliveryId,
        payload: {
          status: parsed.data.status,
          receivedQty: parsedQty,
          note: parsed.data.note || undefined,
        },
      });
      onUpdated(response.status);
    } catch (problem) {
      setError(getErrorMessage(problem, 'Unable to update delivery status.'));
    }
  }

  return (
    <div
      className="drv-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drv-status-title"
    >
      <div ref={modalRef} className="drv-modal">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <div>
            <h2 id="drv-status-title" className="drv-section-title">
              Update Delivery Status
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: 12.5, color: '#5f6f62' }}>
              {shipmentCode} · Currently {deliveryStatusLabel(currentStatus)}
            </p>
          </div>
          <button
            type="button"
            className="drv-notif-btn"
            aria-label="Close modal"
            disabled={submitting}
            onClick={() => {
              if (!submitting) handleClose();
            }}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        {options.length === 0 ? (
          <div style={{ marginTop: 18 }}>
            <p style={{ color: '#5f6f62' }}>
              This delivery is already in a final state ({deliveryStatusLabel(currentStatus)}).
            </p>
            <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" className="drv-btn-outline" onClick={onClose}>
                Close
              </button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={(event) => void handleSubmit(event)}
            style={{ marginTop: 18, display: 'grid', gap: 14 }}
          >
            {error ? (
              <div className="drv-alert error" role="alert" style={{ marginBottom: 0 }}>
                {error}
              </div>
            ) : null}

            <div className="drv-field">
              <label htmlFor="drv-next-status">Next Milestone</label>
              <select
                id="drv-next-status"
                className="drv-select"
                value={status}
                onChange={(event) =>
                  setStatus(event.target.value as 'in_transit' | 'arrived' | 'completed')
                }
              >
                {options.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {status === 'completed' ? (
              <div className="drv-field">
                <label htmlFor="drv-received-qty">Handed Over Quantity (kg)</label>
                <input
                  id="drv-received-qty"
                  className="drv-input"
                  type="number"
                  min="0.1"
                  step="0.1"
                  value={receivedQty}
                  onChange={(event) => setReceivedQty(event.target.value)}
                  placeholder="e.g. 500"
                />
              </div>
            ) : null}

            <div className="drv-field">
              <label htmlFor="drv-status-note">Progress Note (optional)</label>
              <textarea
                id="drv-status-note"
                className="drv-textarea"
                rows={3}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Optional handover or stop arrival note..."
                maxLength={240}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 4 }}>
              <button
                type="button"
                className="drv-btn-outline"
                onClick={handleClose}
                disabled={submitting}
              >
                Cancel
              </button>
              <button type="submit" className="drv-btn-primary" disabled={submitting}>
                {submitting ? 'Updating...' : 'Save Status'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

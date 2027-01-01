'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowUpRight, MapPin } from 'lucide-react';
import { clsx } from 'clsx';
import { useOwnerProfile } from '../api/hooks';

type OwnerProfileViewProps = {
  mode?: 'settings';
  regionLabel: string;
  refreshKey: number;
  driverModeBusy: boolean;
  driverModeError?: string;
  driverModeErrorCode?: string;
  driverModeInfo?: string;
  onToggleDriverMode: () => void;
  onSwitchToDriver?: () => void;
  onUpdated?: () => void;
};

export function OwnerProfileView({
  regionLabel,
  driverModeBusy,
  driverModeError = '',
  driverModeErrorCode = '',
  driverModeInfo = '',
  onToggleDriverMode,
  onSwitchToDriver,
}: OwnerProfileViewProps) {
  const [confirmDisable, setConfirmDisable] = useState(false);
  const profileQuery = useOwnerProfile();
  const profile = profileQuery.data?.profile ?? null;

  return (
    <div>
      <div className="drv-page-header">
        <div>
          <h1 className="drv-page-title">Settings</h1>
          <p className="drv-page-sub">
            Manage dual Vehicle Owner + Driver access and workspace preferences.
          </p>
        </div>
        <div className="drv-region-pill">
          <MapPin size={14} aria-hidden="true" />
          <span>{regionLabel || 'Sri Lanka Fleet Network'}</span>
        </div>
      </div>

      <div className="drv-card" style={{ maxWidth: 720, display: 'grid', gap: 16 }}>
        <h2 className="drv-section-title">Driver Access</h2>
        <div className="drv-toggle-row">
          <div>
            <strong style={{ display: 'block', fontSize: 14 }}>Driver Access</strong>
            <span style={{ fontSize: 12.5, color: '#5f6f62' }}>
              Enable your account to use the Driver workspace and accept delivery assignments once
              verified.
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(profile?.alsoActAsDriver)}
            aria-label="Driver Access"
            disabled={driverModeBusy || !profile}
            className={clsx('drv-switch', profile?.alsoActAsDriver && 'on')}
            onClick={() => {
              if (profile?.alsoActAsDriver) {
                setConfirmDisable(true);
              } else {
                onToggleDriverMode();
              }
            }}
          >
            <span className="drv-switch-knob" />
          </button>
        </div>
        {confirmDisable ? (
          <div className="drv-alert info" role="status" style={{ margin: 0 }}>
            <span>
              Disable Driver Access? You will stop receiving new offers, while your driver profile
              and history are kept.
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="drv-btn-primary"
                disabled={driverModeBusy}
                onClick={() => {
                  setConfirmDisable(false);
                  onToggleDriverMode();
                }}
              >
                {driverModeBusy ? 'Disabling...' : 'Confirm Disable'}
              </button>
              <button
                type="button"
                className="drv-btn-outline"
                disabled={driverModeBusy}
                onClick={() => setConfirmDisable(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : null}
        {driverModeInfo ? (
          <div className="drv-alert success" role="status" style={{ margin: 0 }}>
            <span>{driverModeInfo}</span>
          </div>
        ) : null}
        {driverModeError ? (
          <div className="drv-alert error" role="alert" style={{ margin: 0 }}>
            <span>{driverModeError}</span>
            {driverModeErrorCode === 'ACTIVE_DELIVERY_IN_PROGRESS' && onSwitchToDriver ? (
              <button type="button" className="drv-btn-link" onClick={onSwitchToDriver}>
                View Active Delivery
              </button>
            ) : null}
          </div>
        ) : null}
        <div>
          <Link href="/" className="drv-btn-outline">
            <span>Back to public website</span>
            <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>
  );
}

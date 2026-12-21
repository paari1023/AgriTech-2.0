'use client';

import Link from 'next/link';
import { ArrowUpRight, MapPin } from 'lucide-react';
import { clsx } from 'clsx';
import type { DriverProfile } from '@/types/driver';

type DriverSettingsProps = {
  driver: DriverProfile | null;
  regionLabel: string;
  dutyBusy: boolean;
  sharingBusy: boolean;
  onToggleDuty: () => void;
  onToggleSharing: () => void;
};

export function DriverSettings({
  driver,
  regionLabel,
  dutyBusy,
  sharingBusy,
  onToggleDuty,
  onToggleSharing,
}: DriverSettingsProps) {
  return (
    <div>
      <div className="drv-page-header">
        <div>
          <h1 className="drv-page-title">Settings</h1>
          <p className="drv-page-sub">
            Configure your duty availability, GPS broadcasting preference, and workspace navigation.
          </p>
        </div>
        <div className="drv-region-pill">
          <MapPin size={14} aria-hidden="true" />
          <span>{regionLabel || 'Sri Lanka Logistics Network'}</span>
        </div>
      </div>

      <div className="drv-card" style={{ maxWidth: 720, display: 'grid', gap: 16 }}>
        <div>
          <h2 className="drv-section-title">Dispatch &amp; Availability</h2>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: '#5f6f62' }}>
            Control whether AgriTech dispatch can match new transport offers to your account.
          </p>
        </div>

        <div className="drv-toggle-row">
          <div>
            <strong style={{ display: 'block', fontSize: 14 }}>Active · On Duty</strong>
            <span style={{ fontSize: 12.5, color: '#5f6f62' }}>
              Show your account as available for new assignments.
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(driver?.isAvailable)}
            aria-label="Toggle On Duty availability"
            disabled={dutyBusy || !driver}
            className={clsx('drv-switch', driver?.isAvailable && 'on')}
            onClick={onToggleDuty}
          >
            <span className="drv-switch-knob" />
          </button>
        </div>

        <div className="drv-toggle-row" style={{ borderTop: 0, paddingTop: 0 }}>
          <div>
            <strong style={{ display: 'block', fontSize: 14 }}>Live GPS Location Sharing</strong>
            <span style={{ fontSize: 12.5, color: '#5f6f62' }}>
              Share telemetry with authorized collection points and warehouses during active routes.
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(driver?.locationSharingEnabled)}
            aria-label="Toggle Live GPS Location Sharing"
            disabled={sharingBusy || !driver}
            className={clsx('drv-switch', driver?.locationSharingEnabled && 'on')}
            onClick={onToggleSharing}
          >
            <span className="drv-switch-knob" />
          </button>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, paddingTop: 6 }}>
          <Link href="/" className="drv-btn-outline">
            <span>Back to public website</span>
            <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>
  );
}

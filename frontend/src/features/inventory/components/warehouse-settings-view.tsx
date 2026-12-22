'use client';

import { useState, type FormEvent } from 'react';
import { CheckCircle2, Clock, MapPin } from 'lucide-react';
import { Alert, Badge, Button, Input } from '@/components/ui';
import { getErrorMessage } from '@/lib/format';
import { EnsureQueryProvider } from '@/lib/query-client';
import type { WarehouseSection, WarehouseSettingsOverview } from '@/types/warehouse';
import { useSaveWarehouseSettings } from '../api/hooks';
import { formatFullDate, formatTonnes, verificationLabel } from '../constants';
import { warehouseSettingsSchema } from '../schemas';

type WarehouseSettingsViewProps = {
  overview: WarehouseSettingsOverview | null;
  regionLabel: string;
  loading: boolean;
  onSaved: (next: WarehouseSettingsOverview) => void;
  onNavigate: (section: WarehouseSection) => void;
};

type WarehouseSettingsFormProps = {
  wh: WarehouseSettingsOverview['warehouse'];
  loading: boolean;
  onSaved: (next: WarehouseSettingsOverview) => void;
  onNavigate: (section: WarehouseSection) => void;
  onError: (msg: string) => void;
  onFeedback: (msg: string) => void;
};

function WarehouseSettingsForm({
  wh,
  loading,
  onSaved,
  onNavigate,
  onError,
  onFeedback,
}: WarehouseSettingsFormProps) {
  const saveMutation = useSaveWarehouseSettings();
  const saving = saveMutation.isPending;

  const [warehouseName, setWarehouseName] = useState(wh?.warehouseName ?? '');
  const [operatorOrganization, setOperatorOrganization] = useState(wh?.operatorOrganization ?? '');
  const [address, setAddress] = useState(wh?.address ?? '');
  const [registrationNumber, setRegistrationNumber] = useState(wh?.registrationNumber ?? '');
  const [coldCapacityTonnes, setColdCapacityTonnes] = useState(
    wh ? String(wh.coldCapacityTonnes) : '',
  );
  const [dryCapacityTonnes, setDryCapacityTonnes] = useState(
    wh ? String(wh.dryCapacityTonnes) : '',
  );
  const [coldTempRange, setColdTempRange] = useState(wh?.coldTempRange ?? '2–8 °C');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    onError('');
    onFeedback('');

    const parsed = warehouseSettingsSchema.safeParse({
      warehouseName,
      operatorOrganization,
      address,
      registrationNumber,
      coldCapacityTonnes,
      dryCapacityTonnes,
      coldTempRange,
    });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!next[key]) next[key] = issue.message;
      }
      setFieldErrors(next);
      return;
    }

    try {
      const updated = await saveMutation.mutateAsync(parsed.data);
      onFeedback('Warehouse and capacity settings saved.');
      onSaved(updated);
    } catch (problem) {
      onError(getErrorMessage(problem, 'Unable to save warehouse settings.'));
    }
  }

  const isVerified = wh?.verificationStatus === 'verified';

  return (
    <form onSubmit={(event) => void handleSubmit(event)} noValidate>
      <div className="drv-form-grid" style={{ marginTop: 18 }}>
        <div className="drv-field">
          <label htmlFor="wh-name">Warehouse name</label>
          <Input
            id="wh-name"
            value={warehouseName}
            onChange={(event) => setWarehouseName(event.target.value)}
            placeholder="e.g. Dambulla Cold Store"
            disabled={loading}
          />
          {fieldErrors.warehouseName ? (
            <span className="drv-field-error">{fieldErrors.warehouseName}</span>
          ) : null}
        </div>

        <div className="drv-field">
          <label htmlFor="wh-org">Operator organization</label>
          <Input
            id="wh-org"
            value={operatorOrganization}
            onChange={(event) => setOperatorOrganization(event.target.value)}
            placeholder="e.g. Harvest Link Logistics (Pvt) Ltd"
            disabled={loading}
          />
        </div>

        <div className="drv-field">
          <label htmlFor="wh-address">Address</label>
          <Input
            id="wh-address"
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            placeholder="e.g. 12 Market Road, Dambulla"
            disabled={loading}
          />
        </div>

        <div className="drv-field">
          <label htmlFor="wh-reg-no">Registration number</label>
          <Input
            id="wh-reg-no"
            value={registrationNumber}
            onChange={(event) => setRegistrationNumber(event.target.value)}
            placeholder="e.g. WH-008 / MAT / 2026"
            disabled={loading}
          />
        </div>

        <div className="drv-field">
          <label htmlFor="wh-cold-cap">Cold capacity (tonnes · {coldTempRange})</label>
          <Input
            id="wh-cold-cap"
            type="number"
            step="0.1"
            min="0"
            value={coldCapacityTonnes}
            onChange={(event) => setColdCapacityTonnes(event.target.value)}
            placeholder="e.g. 10.0"
            disabled={loading}
          />
          {fieldErrors.coldCapacityTonnes ? (
            <span className="drv-field-error">{fieldErrors.coldCapacityTonnes}</span>
          ) : null}
        </div>

        <div className="drv-field">
          <label htmlFor="wh-dry-cap">Dry capacity (tonnes · ambient)</label>
          <Input
            id="wh-dry-cap"
            type="number"
            step="0.1"
            min="0"
            value={dryCapacityTonnes}
            onChange={(event) => setDryCapacityTonnes(event.target.value)}
            placeholder="e.g. 20.0"
            disabled={loading}
          />
          {fieldErrors.dryCapacityTonnes ? (
            <span className="drv-field-error">{fieldErrors.dryCapacityTonnes}</span>
          ) : null}
        </div>

        <div className="drv-field full">
          <label htmlFor="wh-temp-range">Cold storage target temperature range</label>
          <Input
            id="wh-temp-range"
            value={coldTempRange}
            onChange={(event) => setColdTempRange(event.target.value)}
            placeholder="e.g. 2–8 °C"
            disabled={loading}
          />
        </div>
      </div>

      <div className="drv-vehicle-bottom" style={{ marginTop: 20, paddingTop: 16 }}>
        <p style={{ margin: 0, fontSize: 12.5, color: '#5f6f62', maxWidth: 460 }}>
          {isVerified
            ? `Read-only authority status${
                wh?.verifiedAt ? ` · verified ${formatFullDate(wh.verifiedAt)}` : ''
              }. Prefilled settings belong to the existing verified warehouse.`
            : 'Authority verification status is read-only and assigned by Consumer Affairs reviewers after document inspection.'}
        </p>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <Button type="submit" variant="primary" disabled={loading || saving}>
            {saving ? 'Saving...' : 'Save Warehouse & Capacity Settings'}
          </Button>
          <Button type="button" variant="outline" onClick={() => onNavigate('profile')}>
            Upload Updated Documents
          </Button>
        </div>
      </div>
    </form>
  );
}

function WarehouseSettingsContent({
  overview,
  regionLabel,
  loading,
  onSaved,
  onNavigate,
}: WarehouseSettingsViewProps) {
  const wh = overview?.warehouse ?? null;
  const cap = overview?.capacity;
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const isVerified = wh?.verificationStatus === 'verified';

  return (
    <div>
      <div className="drv-page-header">
        <div>
          <h1 className="drv-page-title">Warehouse Settings</h1>
          <p className="drv-page-sub">
            Manage your registered warehouse details, operational capacities, and authority
            verification.
          </p>
        </div>
        <div className="drv-region-pill">
          <MapPin size={14} aria-hidden="true" />
          <span>{regionLabel || 'Sri Lanka Storage Network'}</span>
        </div>
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}
      {feedback ? <Alert variant="success">{feedback}</Alert> : null}

      {/* Top 3 Summary Cards */}
      <div className="drv-kpi-grid-3">
        <div className="drv-card">
          <div className="drv-kpi-label">Warehouse</div>
          <div className="drv-kpi-row">
            <span className="drv-kpi-value">{wh?.warehouseCode || 'Unregistered'}</span>
          </div>
          <div className="drv-kpi-sub">{wh?.warehouseName || 'Register your warehouse below'}</div>
        </div>

        <div className="drv-card">
          <div className="drv-kpi-label">Total capacity</div>
          <div className="drv-kpi-row">
            <span className="drv-kpi-value">{formatTonnes(cap?.totalCapacityTonnes ?? 0)}</span>
          </div>
          <div className="drv-kpi-sub">
            {formatTonnes(cap?.coldTotalTonnes ?? 0)} cold ·{' '}
            {formatTonnes(cap?.dryTotalTonnes ?? 0)} dry
          </div>
        </div>

        <div className="drv-card">
          <div className="drv-kpi-label">Current occupancy</div>
          <div className="drv-kpi-row">
            <span className="drv-kpi-value">{cap?.totalOccupancyPercent ?? 0}%</span>
          </div>
          <div className="drv-kpi-sub">
            {formatTonnes(cap?.totalUsedTonnes ?? 0)} /{' '}
            {formatTonnes(cap?.totalCapacityTonnes ?? 0)} utilized
          </div>
        </div>
      </div>

      {/* Register Warehouse Card */}
      <section className="drv-card" aria-labelledby="wh-register-heading">
        <div className="drv-vehicle-top">
          <div>
            <h2 id="wh-register-heading" className="drv-section-title">
              Register warehouse
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: 12.5, color: '#5f6f62' }}>
              {wh
                ? `${wh.warehouseCode} · ${isVerified ? 'existing verified record' : 'pending verification record'}`
                : 'Enter your warehouse registration details and operational storage capacity'}
            </p>
          </div>
          <Badge variant={isVerified ? 'success' : 'warning'} style={{ gap: 5 }}>
            {isVerified ? (
              <CheckCircle2 size={13} aria-hidden="true" />
            ) : (
              <Clock size={13} aria-hidden="true" />
            )}
            <span>
              Consumer Affairs Verification:{' '}
              {verificationLabel(wh?.verificationStatus ?? 'pending')}
            </span>
          </Badge>
        </div>

        <WarehouseSettingsForm
          key={wh?.id ?? 'unregistered'}
          wh={wh}
          loading={loading}
          onSaved={onSaved}
          onNavigate={onNavigate}
          onError={setError}
          onFeedback={setFeedback}
        />
      </section>
    </div>
  );
}

export function WarehouseSettingsView(props: WarehouseSettingsViewProps) {
  return (
    <EnsureQueryProvider>
      <WarehouseSettingsContent {...props} />
    </EnsureQueryProvider>
  );
}

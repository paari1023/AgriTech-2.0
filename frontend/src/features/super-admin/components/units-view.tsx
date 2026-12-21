'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Edit3, Plus, RefreshCw, Users } from 'lucide-react';
import { getErrorMessage } from '@/lib/format';
import { EnsureQueryProvider } from '@/lib/query-client';
import { useCreateUnit, useSectors, useUnits, useUpdateUnit } from '../api/hooks';
import type { AdminUnit } from '@/types/super-admin';
import { unitFormSchema } from '../schemas';

export function UnitsView() {
  return (
    <EnsureQueryProvider>
      <UnitsContent />
    </EnsureQueryProvider>
  );
}

function UnitsContent() {
  const searchParams = useSearchParams();
  const [sectorFilter, setSectorFilter] = useState(searchParams.get('sectorId') ?? '');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const sectorsQuery = useSectors();
  const unitsQuery = useUnits(sectorFilter || undefined);
  const createUnitMutation = useCreateUnit();
  const updateUnitMutation = useUpdateUnit();
  const sectors = sectorsQuery.data?.sectors ?? [];
  const units = useMemo(() => unitsQuery.data?.units ?? [], [unitsQuery.data]);
  const loading = sectorsQuery.isPending || unitsQuery.isPending;
  const queryError = sectorsQuery.error || unitsQuery.error;
  const loadError = queryError
    ? getErrorMessage(queryError, 'Failed to load administrative units.')
    : null;

  const [showCreate, setShowCreate] = useState(false);
  const [sectorId, setSectorId] = useState(searchParams.get('sectorId') ?? '');
  const [unitType, setUnitType] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  const [editTarget, setEditTarget] = useState<AdminUnit | null>(null);
  const [editType, setEditType] = useState('');
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editStatus, setEditStatus] = useState<'active' | 'inactive'>('active');
  const busy = createUnitMutation.isPending || updateUnitMutation.isPending;

  function loadAll() {
    void Promise.all([sectorsQuery.refetch(), unitsQuery.refetch()]);
  }

  // Group into Sector -> Unit Type -> Units hierarchy.
  const hierarchy = useMemo(() => {
    const map = new Map<
      string,
      { sectorName: string; sectorCode: string; byType: Map<string, AdminUnit[]> }
    >();
    for (const unit of units) {
      let entry = map.get(unit.sectorId);
      if (!entry) {
        entry = {
          sectorName: unit.sectorName,
          sectorCode: unit.sectorCode,
          byType: new Map<string, AdminUnit[]>(),
        };
        map.set(unit.sectorId, entry);
      }
      const list = entry.byType.get(unit.unitType) ?? [];
      list.push(unit);
      entry.byType.set(unit.unitType, list);
    }
    return Array.from(map.entries());
  }, [units]);

  async function handleCreate() {
    const parsed = unitFormSchema.safeParse({ sectorId, unitType, code, name, description });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check unit details before saving.');
      return;
    }
    setError(null);
    setNotice(null);
    try {
      await createUnitMutation.mutateAsync(parsed.data);
      setShowCreate(false);
      setUnitType('');
      setCode('');
      setName('');
      setDescription('');
      setNotice('Administrative unit created.');
    } catch (problem) {
      setError(getErrorMessage(problem, 'Could not create unit.'));
    }
  }

  function openEdit(unit: AdminUnit) {
    setEditTarget(unit);
    setEditType(unit.unitType);
    setEditName(unit.name);
    setEditDesc(unit.description);
    setEditStatus(unit.status);
  }

  async function handleUpdate() {
    if (!editTarget) return;
    setError(null);
    setNotice(null);
    try {
      await updateUnitMutation.mutateAsync({
        id: editTarget.id,
        payload: {
          unitType: editType.trim(),
          name: editName.trim(),
          description: editDesc.trim(),
          status: editStatus,
        },
      });
      setEditTarget(null);
      setNotice('Administrative unit updated.');
    } catch (problem) {
      setError(getErrorMessage(problem, 'Could not update unit.'));
    }
  }

  return (
    <div>
      <div className="sa-page-head">
        <div>
          <h1>Administrative Units</h1>
          <p className="sa-page-sub">
            Organise institutional entities under the Sector → Unit Type → Unit hierarchy and
            inspect administrators assigned to each unit.
          </p>
        </div>
        <div className="sa-actions-row">
          <button
            type="button"
            className="sa-btn"
            onClick={loadAll}
            disabled={loading}
          >
            <RefreshCw size={14} />
            Refresh
          </button>
          <button
            type="button"
            className="sa-btn sa-btn-primary"
            onClick={() => setShowCreate((prev) => !prev)}
          >
            <Plus size={14} />
            Create Unit
          </button>
        </div>
      </div>

      {error || loadError ? (
        <div className="sa-alert sa-alert-error" role="alert">
          {error || loadError}
        </div>
      ) : null}
      {notice ? (
        <div className="sa-alert sa-alert-success" role="status">
          {notice}
        </div>
      ) : null}

      {showCreate ? (
        <section className="sa-panel" style={{ marginBottom: 20 }}>
          <div className="sa-panel-head">
            <h2>Add Administrative Unit</h2>
          </div>
          <div className="sa-panel-body">
            <div className="sa-form-grid">
              <div className="sa-field">
                <label htmlFor="unit-sector">Parent Sector</label>
                <select
                  id="unit-sector"
                  className="sa-select"
                  value={sectorId}
                  onChange={(e) => setSectorId(e.target.value)}
                >
                  <option value="">Select sector…</option>
                  {sectors
                    .filter((s) => s.status === 'active')
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                </select>
              </div>
              <div className="sa-field">
                <label htmlFor="unit-type">Unit Type</label>
                <input
                  id="unit-type"
                  type="text"
                  className="sa-input"
                  placeholder="e.g. Bank, Regional Office, Storage Zone"
                  value={unitType}
                  onChange={(e) => setUnitType(e.target.value)}
                />
              </div>
              <div className="sa-field">
                <label htmlFor="unit-code">Unit Code</label>
                <input
                  id="unit-code"
                  type="text"
                  className="sa-input"
                  placeholder="e.g. central-province-ag"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </div>
              <div className="sa-field">
                <label htmlFor="unit-name">Unit Name</label>
                <input
                  id="unit-name"
                  type="text"
                  className="sa-input"
                  placeholder="Institutional unit name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="sa-field sa-field-full">
                <label htmlFor="unit-desc">Description</label>
                <textarea
                  id="unit-desc"
                  className="sa-textarea"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
              <div
                className="sa-field-full"
                style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}
              >
                <button type="button" className="sa-btn" onClick={() => setShowCreate(false)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="sa-btn sa-btn-primary"
                  disabled={busy}
                  onClick={() => void handleCreate()}
                >
                  {busy ? 'Creating…' : 'Create Unit'}
                </button>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      <div className="sa-panel" style={{ marginBottom: 16 }}>
        <div className="sa-toolbar" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <label htmlFor="filter-unit-sector" className="sa-field-label">
              Filter by Sector:
            </label>
            <select
              id="filter-unit-sector"
              className="sa-select"
              value={sectorFilter}
              onChange={(e) => setSectorFilter(e.target.value)}
            >
              <option value="">All Sectors</option>
              {sectors.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <span className="sa-help">{units.length} unit(s)</span>
        </div>
      </div>

      {loading ? (
        <div className="sa-panel">
          <div className="sa-empty">Loading administrative hierarchy…</div>
        </div>
      ) : hierarchy.length === 0 ? (
        <div className="sa-panel">
          <div className="sa-empty">
            <strong>No administrative units created yet</strong>
            Use &ldquo;Create Unit&rdquo; to register institutional entities under any active
            sector.
          </div>
        </div>
      ) : (
        hierarchy.map(([secId, group]) => (
          <section key={secId} className="sa-tree-sector" aria-label={group.sectorName}>
            <div className="sa-tree-sector-head">
              <div>
                <h3>{group.sectorName}</h3>
                <span className="sa-help">
                  <code>{group.sectorCode}</code>
                </span>
              </div>
              <Link
                href={`/super-admin/administrators?sectorId=${encodeURIComponent(secId)}`}
                className="sa-btn sa-btn-sm"
              >
                <Users size={12} />
                Sector Administrators
              </Link>
            </div>
            {Array.from(group.byType.entries()).map(([typeName, list]) => (
              <div key={typeName} className="sa-tree-type-group">
                <div className="sa-tree-type-label">Unit Type: {typeName}</div>
                <div className="sa-table-wrap">
                  <table className="sa-table">
                    <thead>
                      <tr>
                        <th>Unit Name</th>
                        <th>Code</th>
                        <th>Assigned Admins</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.map((unit) => (
                        <tr key={unit.id}>
                          <td>
                            <strong>{unit.name}</strong>
                            {unit.description ? (
                              <div className="sa-help">{unit.description}</div>
                            ) : null}
                          </td>
                          <td>
                            <code>{unit.code}</code>
                          </td>
                          <td>{unit.adminCount}</td>
                          <td>
                            <span className={`sa-badge sa-badge-${unit.status}`}>
                              {unit.status}
                            </span>
                          </td>
                          <td>
                            <div className="sa-actions-row">
                              <Link
                                href={`/super-admin/administrators?unitId=${encodeURIComponent(unit.id)}`}
                                className="sa-btn sa-btn-sm"
                              >
                                <Users size={12} />
                                Admins
                              </Link>
                              <button
                                type="button"
                                className="sa-btn sa-btn-sm"
                                onClick={() => openEdit(unit)}
                              >
                                <Edit3 size={12} />
                                Edit
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </section>
        ))
      )}

      {editTarget ? (
        <div
          className="sa-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-unit-title"
        >
          <div className="sa-modal">
            <div className="sa-modal-head">
              <h3 id="edit-unit-title">Edit Unit — {editTarget.code}</h3>
            </div>
            <div className="sa-modal-body">
              <div className="sa-form-grid">
                <div className="sa-field">
                  <label htmlFor="edit-unit-type">Unit Type</label>
                  <input
                    id="edit-unit-type"
                    type="text"
                    className="sa-input"
                    value={editType}
                    onChange={(e) => setEditType(e.target.value)}
                  />
                </div>
                <div className="sa-field">
                  <label htmlFor="edit-unit-status">Status</label>
                  <select
                    id="edit-unit-status"
                    className="sa-select"
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as 'active' | 'inactive')}
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
                <div className="sa-field sa-field-full">
                  <label htmlFor="edit-unit-name">Unit Name</label>
                  <input
                    id="edit-unit-name"
                    type="text"
                    className="sa-input"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                  />
                </div>
                <div className="sa-field sa-field-full">
                  <label htmlFor="edit-unit-desc">Description</label>
                  <textarea
                    id="edit-unit-desc"
                    className="sa-textarea"
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                  />
                </div>
              </div>
            </div>
            <div className="sa-modal-foot">
              <button
                type="button"
                className="sa-btn"
                disabled={busy}
                onClick={() => setEditTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="sa-btn sa-btn-primary"
                disabled={busy}
                onClick={() => void handleUpdate()}
              >
                {busy ? 'Saving…' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

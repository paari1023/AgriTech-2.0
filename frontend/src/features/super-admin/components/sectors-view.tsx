'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Building2, Edit3, Plus, RefreshCw } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { DataTable, type DataTableColumnDef } from '@/components/data-table/data-table';
import {
  Alert,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Select,
  buttonVariants,
} from '@/components/ui';
import { cn } from '@/lib/utils';
import { EnsureQueryProvider } from '@/lib/query-client';
import type { AdminSector } from '@/types/super-admin';
import { ADMIN_ROLE_LABELS, ASSIGNABLE_ADMIN_ROLES } from '../constants';
import { sectorFormSchema } from '../schemas';
import { useCreateSector, useSectors, useUpdateSector } from '../api/hooks';

function SectorsContent() {
  const { data, isLoading, isFetching, error: queryError, refetch } = useSectors();
  const sectors = data?.sectors ?? [];
  const createSectorMutation = useCreateSector();
  const updateSectorMutation = useUpdateSector();

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [roleCodes, setRoleCodes] = useState<string[]>(['department_admin']);

  const [editTarget, setEditTarget] = useState<AdminSector | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editStatus, setEditStatus] = useState<'active' | 'inactive'>('active');
  const [editRoles, setEditRoles] = useState<string[]>([]);

  const busy = createSectorMutation.isPending || updateSectorMutation.isPending;

  async function handleCreate() {
    const parsed = sectorFormSchema.safeParse({ code, name, description, roleCodes });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check sector details before saving.');
      return;
    }
    setError(null);
    setNotice(null);
    try {
      await createSectorMutation.mutateAsync(parsed.data);
      setShowCreate(false);
      setCode('');
      setName('');
      setDescription('');
      setRoleCodes(['department_admin']);
      setNotice('Administrative sector created.');
    } catch (problem) {
      setError(problem instanceof ApiError ? problem.message : 'Could not create sector.');
    }
  }

  function openEdit(sector: AdminSector) {
    setEditTarget(sector);
    setEditName(sector.name);
    setEditDesc(sector.description);
    setEditStatus(sector.status);
    setEditRoles([...sector.roleCodes]);
  }

  async function handleUpdate() {
    if (!editTarget) return;
    setError(null);
    setNotice(null);
    try {
      await updateSectorMutation.mutateAsync({
        id: editTarget.id,
        payload: {
          name: editName.trim(),
          description: editDesc.trim(),
          status: editStatus,
          roleCodes: editRoles,
        },
      });
      setEditTarget(null);
      setNotice('Sector configuration updated.');
    } catch (problem) {
      setError(problem instanceof ApiError ? problem.message : 'Could not update sector.');
    }
  }

  const columns: DataTableColumnDef<AdminSector>[] = [
    {
      accessorKey: 'name',
      header: 'Sector',
      cell: ({ row }) => (
        <>
          <strong>{row.original.name}</strong>
          <div className="sa-help">
            <code>{row.original.code}</code>
            {row.original.description ? ` · ${row.original.description}` : ''}
          </div>
        </>
      ),
    },
    {
      id: 'roles',
      header: 'Available Roles',
      cell: ({ row }) => (
        <div className="sa-pill-list">
          {row.original.roleCodes.map((rc) => (
            <Badge key={rc}>{ADMIN_ROLE_LABELS[rc] ?? rc}</Badge>
          ))}
        </div>
      ),
    },
    { accessorKey: 'unitCount', header: 'Units' },
    { accessorKey: 'adminCount', header: 'Active Admins' },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => (
        <Badge variant={row.original.status === 'active' ? 'success' : 'neutral'}>
          {row.original.status}
        </Badge>
      ),
    },
    {
      id: 'actions',
      header: 'Actions',
      cell: ({ row }) => (
        <div className="sa-actions-row">
          <Link
            href={`/super-admin/units?sectorId=${encodeURIComponent(row.original.id)}`}
            className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}
          >
            <Building2 size={12} />
            Units
          </Link>
          <Button variant="outline" size="sm" onClick={() => openEdit(row.original)}>
            <Edit3 size={12} />
            Edit
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <div className="sa-page-head">
        <div>
          <h1>Administrative Sectors</h1>
          <p className="sa-page-sub">
            Configure the sectors that structure AgriTech governance and specify which canonical
            administrative roles are enabled within each sector.
          </p>
        </div>
        <div className="sa-actions-row">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void refetch()}
            disabled={isLoading || isFetching}
          >
            <RefreshCw size={14} />
            Refresh
          </Button>
          <Button variant="primary" size="sm" onClick={() => setShowCreate((prev) => !prev)}>
            <Plus size={14} />
            Add Sector
          </Button>
        </div>
      </div>

      {queryError ? <Alert variant="error">{queryError.message}</Alert> : null}
      {error ? <Alert variant="error">{error}</Alert> : null}
      {notice ? <Alert variant="success">{notice}</Alert> : null}

      {showCreate ? (
        <section className="sa-panel" style={{ marginBottom: 20 }}>
          <div className="sa-panel-head">
            <h2>Create Administrative Sector</h2>
          </div>
          <div className="sa-panel-body">
            <div className="sa-form-grid">
              <div className="sa-field">
                <label htmlFor="sec-code">Sector code</label>
                <Input
                  id="sec-code"
                  type="text"
                  placeholder="export_compliance"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
                <span className="sa-help">Lowercase snake_case identifier.</span>
              </div>
              <div className="sa-field">
                <label htmlFor="sec-name">Sector name</label>
                <Input
                  id="sec-name"
                  type="text"
                  placeholder="Export Compliance & Trade"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="sa-field sa-field-full">
                <label htmlFor="sec-desc">Description</label>
                <textarea
                  id="sec-desc"
                  className="sa-textarea"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
              <div className="sa-field sa-field-full">
                <span className="sa-field-label">Enabled administrative roles</span>
                <div className="sa-checkbox-grid">
                  {ASSIGNABLE_ADMIN_ROLES.map((role) => (
                    <label key={role.code} className="sa-checkbox-item">
                      <input
                        type="checkbox"
                        checked={roleCodes.includes(role.code)}
                        onChange={() =>
                          setRoleCodes((prev) =>
                            prev.includes(role.code)
                              ? prev.filter((r) => r !== role.code)
                              : [...prev, role.code],
                          )
                        }
                      />
                      <span>
                        <strong>{role.label}</strong>
                        <div className="sa-help">{role.scopeHint}</div>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
              <div
                className="sa-field-full"
                style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}
              >
                <Button variant="outline" size="sm" onClick={() => setShowCreate(false)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={busy}
                  onClick={() => void handleCreate()}
                >
                  {busy ? 'Creating…' : 'Create Sector'}
                </Button>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      <DataTable
        columns={columns}
        data={sectors}
        isLoading={isLoading}
        emptyTitle="No administrative sectors configured"
        emptyDescription="Create a sector to begin organising units and onboarding administrators."
      />

      <Dialog
        open={editTarget !== null}
        onOpenChange={(open) => {
          if (!open) setEditTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle id="edit-sector-title">
              Edit Sector — {editTarget?.code ?? ''}
            </DialogTitle>
            <DialogDescription>Update sector details, status, and roles.</DialogDescription>
          </DialogHeader>
          <div className="sa-form-grid">
            <div className="sa-field">
              <label htmlFor="edit-sec-name">Name</label>
              <Input
                id="edit-sec-name"
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
              />
            </div>
            <div className="sa-field">
              <label htmlFor="edit-sec-status">Status</label>
              <Select
                id="edit-sec-status"
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as 'active' | 'inactive')}
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </Select>
            </div>
            <div className="sa-field sa-field-full">
              <label htmlFor="edit-sec-desc">Description</label>
              <textarea
                id="edit-sec-desc"
                className="sa-textarea"
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
              />
            </div>
            <div className="sa-field sa-field-full">
              <span className="sa-field-label">Enabled roles in this sector</span>
              <div className="sa-checkbox-grid">
                {ASSIGNABLE_ADMIN_ROLES.map((role) => (
                  <label key={role.code} className="sa-checkbox-item">
                    <input
                      type="checkbox"
                      checked={editRoles.includes(role.code)}
                      onChange={() =>
                        setEditRoles((prev) =>
                          prev.includes(role.code)
                            ? prev.filter((r) => r !== role.code)
                            : [...prev, role.code],
                        )
                      }
                    />
                    <span>
                      <strong>{role.label}</strong>
                    </span>
                  </label>
                ))}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" disabled={busy} onClick={() => setEditTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={busy}
              onClick={() => void handleUpdate()}
            >
              {busy ? 'Saving…' : 'Save Changes'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function SectorsView() {
  return (
    <EnsureQueryProvider>
      <SectorsContent />
    </EnsureQueryProvider>
  );
}

'use client';

import clsx from 'clsx';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { ClipboardCheck, MailPlus, Users } from 'lucide-react';
import { Button, RefreshButton } from '@/components/ui';
import { EnsureQueryProvider } from '@/lib/query-client';
import { superAdminKeys } from '../api/queries';
import { AccessRequestsView } from './access-requests-view';
import { AdministratorsView } from './administrators-view';
import { InvitationsView } from './invitations-view';

type AdminTab = 'directory' | 'invitations' | 'access-requests';

function parseTab(value: string | null): AdminTab {
  if (value === 'invitations' || value === 'access-requests') return value;
  return 'directory';
}

export function AdministratorsHubView() {
  return (
    <EnsureQueryProvider>
      <AdministratorsHubContent />
    </EnsureQueryProvider>
  );
}

function AdministratorsHubContent() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeTab = parseTab(searchParams.get('tab'));
  const [inviteFormOpen, setInviteFormOpen] = useState(
    activeTab === 'invitations' && searchParams.get('new') === '1',
  );
  const [isRefreshing, setIsRefreshing] = useState(false);

  async function handleRefresh() {
    setIsRefreshing(true);
    try {
      await queryClient.invalidateQueries({ queryKey: superAdminKeys.all });
    } finally {
      setIsRefreshing(false);
    }
  }

  function selectTab(nextTab: AdminTab, openInvite = false) {
    setInviteFormOpen(openInvite);
    const params = new URLSearchParams();
    if (nextTab !== 'directory') {
      params.set('tab', nextTab);
    }
    if (nextTab === 'invitations' && openInvite) {
      params.set('new', '1');
    }
    const qs = params.toString();
    router.replace(qs ? `/super-admin/administrators?${qs}` : '/super-admin/administrators', {
      scroll: false,
    });
  }

  return (
    <div>
      <div className="sa-page-head">
        <div>
          <h1>Administrators</h1>
          <p className="sa-page-sub">
            Manage the administrator directory, issue email onboarding invitations, and review
            staff-initiated access requests from one control point.
          </p>
        </div>
        <div className="sa-actions-row">
          <RefreshButton isRefreshing={isRefreshing} onClick={() => void handleRefresh()} />
          <Button
            variant="primary"
            size="sm"
            leftIcon={<MailPlus size={14} aria-hidden="true" />}
            onClick={() => {
              if (activeTab === 'invitations' && inviteFormOpen) {
                setInviteFormOpen(false);
              } else {
                selectTab('invitations', true);
              }
            }}
          >
            {activeTab === 'invitations' && inviteFormOpen
              ? 'Close Invite Form'
              : 'Invite Administrator'}
          </Button>
        </div>
      </div>

      <div className="sa-section-tabs" role="tablist" aria-label="Administrator sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'directory'}
          className={clsx('sa-section-tab', activeTab === 'directory' && 'active')}
          onClick={() => selectTab('directory')}
        >
          <Users aria-hidden="true" />
          <span>Directory</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'invitations'}
          className={clsx('sa-section-tab', activeTab === 'invitations' && 'active')}
          onClick={() => selectTab('invitations', false)}
        >
          <MailPlus aria-hidden="true" />
          <span>Invitations</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'access-requests'}
          className={clsx('sa-section-tab', activeTab === 'access-requests' && 'active')}
          onClick={() => selectTab('access-requests')}
        >
          <ClipboardCheck aria-hidden="true" />
          <span>Access Requests</span>
        </button>
      </div>

      {activeTab === 'directory' ? <AdministratorsView embedded /> : null}
      {activeTab === 'invitations' ? (
        <InvitationsView
          embedded
          inviteFormOpen={inviteFormOpen}
          onInviteFormOpenChange={setInviteFormOpen}
        />
      ) : null}
      {activeTab === 'access-requests' ? <AccessRequestsView embedded /> : null}
    </div>
  );
}

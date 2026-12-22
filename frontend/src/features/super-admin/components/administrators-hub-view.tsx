'use client';

import clsx from 'clsx';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { ClipboardCheck, MailPlus, RefreshCw, Users } from 'lucide-react';
import { AccessRequestsView } from './access-requests-view';
import { AdministratorsView } from './administrators-view';
import { InvitationsView } from './invitations-view';

type AdminTab = 'directory' | 'invitations' | 'access-requests';

function parseTab(value: string | null): AdminTab {
  if (value === 'invitations' || value === 'access-requests') return value;
  return 'directory';
}

export function AdministratorsHubView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeTab = parseTab(searchParams.get('tab'));
  const [inviteFormOpen, setInviteFormOpen] = useState(
    activeTab === 'invitations' && searchParams.get('new') === '1',
  );
  const [refreshKey, setRefreshKey] = useState(0);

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
          <button
            type="button"
            className="sa-btn"
            onClick={() => setRefreshKey((prev) => prev + 1)}
          >
            <RefreshCw size={14} />
            Refresh
          </button>
          <button
            type="button"
            className="sa-btn sa-btn-primary"
            onClick={() => {
              if (activeTab === 'invitations' && inviteFormOpen) {
                setInviteFormOpen(false);
              } else {
                selectTab('invitations', true);
              }
            }}
          >
            <MailPlus size={14} />
            {activeTab === 'invitations' && inviteFormOpen
              ? 'Close Invite Form'
              : 'Invite Administrator'}
          </button>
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

      {activeTab === 'directory' ? <AdministratorsView key={`dir-${refreshKey}`} embedded /> : null}
      {activeTab === 'invitations' ? (
        <InvitationsView
          key={`inv-${refreshKey}`}
          embedded
          inviteFormOpen={inviteFormOpen}
          onInviteFormOpenChange={setInviteFormOpen}
        />
      ) : null}
      {activeTab === 'access-requests' ? (
        <AccessRequestsView key={`req-${refreshKey}`} embedded />
      ) : null}
    </div>
  );
}

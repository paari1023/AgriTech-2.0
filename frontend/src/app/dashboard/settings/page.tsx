import { DashboardApp } from '@/features/dashboard/components/dashboard-app';
import { AccountSettingsView } from '@/features/identity/components/account-settings-view';

export default function DashboardSettingsPage() {
  return (
    <DashboardApp moduleKey="identity" subView="settings">
      <AccountSettingsView />
    </DashboardApp>
  );
}

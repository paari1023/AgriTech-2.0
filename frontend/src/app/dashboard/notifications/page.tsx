import { DashboardApp } from '@/features/dashboard/components/dashboard-app';
import { NotificationsPageView } from '@/features/notifications/components';

export default function DashboardNotificationsPage() {
  return (
    <DashboardApp moduleKey="identity" subView="notifications">
      <NotificationsPageView />
    </DashboardApp>
  );
}

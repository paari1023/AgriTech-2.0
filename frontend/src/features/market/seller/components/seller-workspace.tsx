import { WorkspacePlaceholder } from '@/components/dashboard/workspace-placeholder';
export function SellerWorkspace(_props: {
  page: string;
  currentUserId?: string;
  onNavigatePage?: (p: never) => void;
}) {
  return <WorkspacePlaceholder moduleName="Seller Market" moduleKey="market" />;
}

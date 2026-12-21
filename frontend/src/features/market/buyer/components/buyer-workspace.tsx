import { WorkspacePlaceholder } from '@/components/dashboard/workspace-placeholder';
export function BuyerWorkspace(_props: {
  page: string;
  currentUserId?: string;
  onNavigatePage?: (p: never) => void;
}) {
  return <WorkspacePlaceholder moduleName="Buyer Market" moduleKey="market" />;
}

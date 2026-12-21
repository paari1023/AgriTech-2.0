import { redirect } from 'next/navigation';

export default function SuperAdminAccessRequestsRedirectPage() {
  redirect('/super-admin/administrators?tab=access-requests');
}

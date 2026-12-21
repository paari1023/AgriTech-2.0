import { redirect } from 'next/navigation';

type PageProps = {
  searchParams: Promise<{ new?: string }>;
};

export default async function SuperAdminInvitationsRedirectPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const qs = params.new === '1' ? 'tab=invitations&new=1' : 'tab=invitations';
  redirect(`/super-admin/administrators?${qs}`);
}

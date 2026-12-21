import type { Metadata } from 'next';
import '../../super-admin/super-admin.css';
import { InviteAcceptFlow } from '@/features/super-admin/components/invite-accept-flow';

export const metadata: Metadata = {
  title: 'Accept Administrator Invitation',
  description: 'Complete verified onboarding for your assigned AgriTech administrative role.',
  robots: { index: false, follow: false },
};

type SearchParamValue = string | string[] | undefined;

type PageProps = {
  searchParams: Promise<{
    token?: SearchParamValue;
    continueUrl?: SearchParamValue;
    apiKey?: SearchParamValue;
    oobCode?: SearchParamValue;
    mode?: SearchParamValue;
    lang?: SearchParamValue;
  }>;
};

function firstParam(value: SearchParamValue): string {
  if (Array.isArray(value)) return value[0]?.trim() ?? '';
  return value?.trim() ?? '';
}

function extractInvitationToken(params: {
  token?: SearchParamValue;
  continueUrl?: SearchParamValue;
}): string {
  const direct = firstParam(params.token);
  if (direct) return direct;
  const continueUrl = firstParam(params.continueUrl);
  if (!continueUrl) return '';
  try {
    const parsed = new URL(continueUrl);
    return parsed.searchParams.get('token')?.trim() ?? '';
  } catch {
    return '';
  }
}

export default async function InviteAcceptPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const token = extractInvitationToken(params);
  return <InviteAcceptFlow token={token} />;
}

import type { Metadata } from 'next';
import './../auth.css';
import { AuthScreen } from '@/features/identity/components/auth-screen';
import { safeNextPath } from '@/lib/safe-next';

export const metadata: Metadata = {
  title: 'Account access',
  description: 'Log in to your AgriTech account.',
};

type LoginPageProps = {
  searchParams: Promise<{
    forgot?: string;
    recovered?: string;
    expired?: string;
    registered?: string;
    invited?: string;
    next?: string;
  }>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  return (
    <AuthScreen
      mode="login"
      initialForgot={params.forgot === '1'}
      recovered={params.recovered === '1'}
      expired={params.expired === '1'}
      registered={params.registered === '1'}
      invited={params.invited === '1'}
      nextPath={safeNextPath(params.next)}
    />
  );
}

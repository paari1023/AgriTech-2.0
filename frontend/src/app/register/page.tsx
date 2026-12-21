import type { Metadata } from 'next';
import './../auth.css';
import { AuthScreen } from '@/features/identity/components/auth-screen';
import { sanitizePublicRegistrationRoles } from '@/features/identity/constants';

export const metadata: Metadata = {
  title: 'Create account',
  description: 'Create your AgriTech account and choose your roles.',
};

type RegisterPageProps = {
  searchParams: Promise<{ roles?: string | string[]; invited?: string }>;
};

export default async function RegisterPage({ searchParams }: RegisterPageProps) {
  const params = await searchParams;
  return (
    <AuthScreen
      mode="register"
      invited={params.invited === '1'}
      initialRoles={sanitizePublicRegistrationRoles(params.roles)}
    />
  );
}

import Link from 'next/link';
import { BrandLogo } from '@/components/brand-logo';
import { AuthFlow } from '@/features/identity/components/auth-flow';

type AuthScreenProps = {
  mode: 'login' | 'register';
  initialForgot?: boolean;
  recovered?: boolean;
  expired?: boolean;
  registered?: boolean;
  invited?: boolean;
  nextPath?: string;
  initialRoles?: string[];
};

export function AuthScreen({
  mode,
  initialForgot = false,
  recovered = false,
  expired = false,
  registered = false,
  invited = false,
  nextPath,
  initialRoles,
}: AuthScreenProps) {
  return (
    <main className="auth-layout">
      <a className="skip-link" href="#account">
        Skip to form
      </a>
      <aside className="auth-story">
        <Link href="/" className="brand brand-on-dark" aria-label="AgriTech home">
          <BrandLogo />
        </Link>
        <div>
          <p className="eyebrow">FROM THE LAND TO THE MARKET</p>
          <blockquote>“Everyone deserves a clear path from harvest to home.”</blockquote>
        </div>
        <span className="auth-story-footer">MADE IN SRI LANKA · FOR SRI LANKA</span>
      </aside>
      <section className="auth-form-wrap" id="account">
        <Link className="back-home" href="/">
          ← Back to AgriTech
        </Link>
        <AuthFlow
          mode={mode}
          initialForgot={initialForgot}
          recovered={recovered}
          expired={expired}
          registered={registered}
          invited={invited}
          nextPath={nextPath}
          initialRoles={initialRoles}
        />
        <p className="auth-footnote">Connected agriculture starts with you.</p>
      </section>
    </main>
  );
}

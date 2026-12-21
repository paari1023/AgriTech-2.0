import Link from 'next/link';
import { BrandLogo } from '@/components/brand-logo';

export default function NotFound() {
  return (
    <main className="brand-page-state">
      <div className="brand-page-state-content">
        <Link href="/" className="brand-page-state-logo" aria-label="AgriTech home">
          <BrandLogo />
        </Link>
        <p className="brand-page-state-code">404</p>
        <h1>This field is fallow.</h1>
        <p>The page you were looking for does not exist, or it may have moved.</p>
        <Link href="/" className="button">
          Back to AgriTech
        </Link>
      </div>
    </main>
  );
}

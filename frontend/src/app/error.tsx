'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { BrandLogo } from '@/components/brand-logo';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="brand-page-state">
      <div className="brand-page-state-content">
        <Link href="/" className="brand-page-state-logo" aria-label="AgriTech home">
          <BrandLogo />
        </Link>
        <p className="brand-page-state-code">Oops</p>
        <h1>Something went wrong.</h1>
        <p>
          The workspace hit an unexpected error. Try again, and contact support if it keeps
          happening.
        </p>
        <button type="button" onClick={reset} className="button">
          Try again
        </button>
      </div>
    </main>
  );
}

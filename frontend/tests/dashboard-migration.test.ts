// @vitest-environment node
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { modulesForRole } from '@/features/dashboard/constants';
import { DASHBOARD_MODULES, moduleLabels } from '@/features/dashboard/types';
import { ROLE_CODES } from '@/types/auth';

const FRONTEND = path.resolve(import.meta.dirname, '..');
const REPO = path.resolve(FRONTEND, '..');

function read(relative: string) {
  return readFileSync(path.join(FRONTEND, relative), 'utf8');
}

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const filePath = path.join(directory, entry.name);
    return entry.isDirectory() ? sourceFiles(filePath) : [filePath];
  });
}

describe('Next.js dashboard foundation', () => {
  it('does not serve or depend on the legacy dashboard island', () => {
    expect(existsSync(path.join(FRONTEND, 'public/legacy-dashboard'))).toBe(false);
    const route = read('src/app/dashboard/[module]/page.tsx');
    expect(route).toContain("from '@/features/dashboard/components/dashboard-app'");
    expect(route).not.toContain('legacy-dashboard');
    expect(route).not.toContain('next/script');
    expect(read('next.config.ts')).not.toContain('legacy-dashboard');
  });

  it('removes the obsolete vanilla frontend and legacy directory', () => {
    expect(existsSync(path.join(REPO, 'legacy'))).toBe(false);
    expect(existsSync(path.join(FRONTEND, 'index.html'))).toBe(false);
    expect(existsSync(path.join(FRONTEND, 'auth.html'))).toBe(false);
    expect(existsSync(path.join(FRONTEND, 'dashboard.html'))).toBe(false);
    expect(existsSync(path.join(FRONTEND, 'app.js'))).toBe(false);
  });

  it('uses TypeScript React source without HTML-string rendering', () => {
    const files = sourceFiles(path.join(FRONTEND, 'src'));
    expect(files.some((file) => /\.(?:js|jsx)$/.test(file))).toBe(false);
    for (const file of files.filter((entry) => /\.(?:ts|tsx)$/.test(entry))) {
      const source = readFileSync(file, 'utf8');
      expect(source, path.relative(FRONTEND, file)).not.toMatch(
        /dangerouslySetInnerHTML|\b(?:innerHTML|outerHTML)\s*=/,
      );
    }
  });

  it('defines role-scoped navigation for all registered roles and modules', () => {
    expect(Object.keys(modulesForRole).sort()).toEqual([...ROLE_CODES].sort());
    expect(new Set(Object.values(modulesForRole).flat())).toEqual(new Set(DASHBOARD_MODULES));
    expect(Object.keys(moduleLabels).sort()).toEqual([...DASHBOARD_MODULES].sort());
    expect(modulesForRole.farmer).not.toContain('governance');
    expect(modulesForRole.super_admin).toContain('governance');
  });

  it('gives each module a route-owned placeholder entry point', () => {
    const route = read('src/app/dashboard/[module]/page.tsx');
    expect(route).toContain('DashboardApp');
    for (const moduleName of DASHBOARD_MODULES) {
      expect(
        existsSync(
          path.join(FRONTEND, `src/features/${moduleName}/components/workspace-placeholder.tsx`),
        ),
        moduleName,
      ).toBe(true);
    }
  });

  it('loads real user data and retains Go-managed logout', () => {
    const shell = read('src/features/dashboard/components/dashboard-app.tsx');
    const authApi = read('src/features/identity/services/auth-api.ts');
    expect(shell).toContain('useCurrentUser');
    expect(shell).toContain('useLogout');
    expect(authApi).toContain("'/api/auth/me'");
    expect(authApi).toContain("'/api/auth/logout'");
  });
});

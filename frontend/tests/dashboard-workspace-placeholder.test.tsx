import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { WorkspacePlaceholder } from '@/components/dashboard/workspace-placeholder';
import { DASHBOARD_MODULES, moduleLabels } from '@/features/dashboard/types';

describe('WorkspacePlaceholder', () => {
  it.each(DASHBOARD_MODULES)('renders a designed empty state for %s', (moduleKey) => {
    render(<WorkspacePlaceholder moduleName={moduleLabels[moduleKey]} moduleKey={moduleKey} />);

    expect(screen.getByRole('heading', { name: 'Coming soon' })).toBeInTheDocument();
    expect(screen.getByText(/In preparation/i)).toBeInTheDocument();
    expect(
      screen.getByText(
        new RegExp(`The ${moduleLabels[moduleKey].toLowerCase()} workspace is being built`, 'i'),
      ),
    ).toBeInTheDocument();
  });

  it('offers no invented action for unfinished modules', () => {
    render(<WorkspacePlaceholder moduleName="Identity" moduleKey="identity" />);

    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

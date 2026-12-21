import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { RolePicker } from '@/features/identity/components/role-picker';
import { publicRegistrationRoleOptions } from '@/features/identity/constants';

function Harness() {
  const [selected, setSelected] = useState<string[]>([]);
  return <RolePicker selected={selected} onChange={setSelected} />;
}

describe('RolePicker', () => {
  it('renders only the seven public registration roles', () => {
    render(<Harness />);
    expect(screen.getAllByRole('checkbox')).toHaveLength(publicRegistrationRoleOptions.length);
    expect(screen.getByLabelText('Farmer')).toBeInTheDocument();
    expect(screen.queryByLabelText('Super Admin')).not.toBeInTheDocument();
  });

  it('tracks multiple selected roles', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByLabelText('Farmer'));
    await user.click(screen.getByLabelText('Buyer'));
    expect(screen.getByLabelText('Farmer')).toBeChecked();
    expect(screen.getByLabelText('Buyer')).toBeChecked();
    expect(screen.getByText(/2/)).toBeInTheDocument();
  });
});

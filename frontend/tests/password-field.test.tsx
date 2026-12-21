import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { UseFormRegisterReturn } from 'react-hook-form';
import { PasswordField } from '@/features/identity/components/password-field';

function registration(): UseFormRegisterReturn {
  return {
    name: 'password',
    onChange: vi.fn(),
    onBlur: vi.fn(),
    ref: vi.fn(),
  } as unknown as UseFormRegisterReturn;
}

describe('PasswordField', () => {
  it('starts masked and toggles visibility', async () => {
    const user = userEvent.setup();
    render(
      <PasswordField
        label="Password"
        registration={registration()}
        autoComplete="current-password"
      />,
    );

    const input = screen.getByLabelText('Password');
    expect(input).toHaveAttribute('type', 'password');

    await user.click(screen.getByRole('button', { name: 'Show password' }));
    expect(input).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Hide password' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(input).toHaveAttribute('type', 'password');
  });

  it('exposes validation errors to assistive technology', () => {
    render(
      <PasswordField
        label="New password"
        registration={registration()}
        autoComplete="new-password"
        error="Use at least 12 characters."
      />,
    );

    const input = screen.getByLabelText('New password');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAttribute('aria-describedby', 'password-password-error');
    expect(screen.getByRole('alert')).toHaveTextContent('Use at least 12 characters.');
  });
});

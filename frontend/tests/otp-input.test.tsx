import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { OtpInput } from '@/features/identity/components/otp-input';

function Harness({ length = 6 }: { length?: number }) {
  const [value, setValue] = useState('');
  return (
    <div>
      <OtpInput length={length} value={value} onChange={setValue} />
      <output data-testid="value">{value}</output>
    </div>
  );
}

describe('OtpInput', () => {
  it('renders one box per configured digit', () => {
    render(<Harness length={6} />);
    expect(screen.getAllByLabelText(/Verification code digit/)).toHaveLength(6);
  });

  it('records typed digits and moves focus forward', () => {
    render(<Harness />);
    const first = screen.getByLabelText('Verification code digit 1');
    const second = screen.getByLabelText('Verification code digit 2');

    fireEvent.change(first, { target: { value: '4' } });
    expect(first).toHaveValue('4');
    expect(second).toHaveFocus();
    expect(screen.getByTestId('value')).toHaveTextContent('4');
  });

  it('fills every box when a code is pasted', () => {
    render(<Harness />);
    const first = screen.getByLabelText('Verification code digit 1');

    fireEvent.paste(first, { clipboardData: { getData: () => '123456' } });

    expect(screen.getByTestId('value')).toHaveTextContent('123456');
    expect(screen.getByLabelText('Verification code digit 6')).toHaveValue('6');
  });

  it('ignores non-numeric paste content', () => {
    render(<Harness />);
    const first = screen.getByLabelText('Verification code digit 1');
    fireEvent.paste(first, { clipboardData: { getData: () => 'abc' } });
    expect(screen.getByTestId('value')).toHaveTextContent('');
  });
});

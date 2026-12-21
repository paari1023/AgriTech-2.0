'use client';

import { useRef } from 'react';

type OtpInputProps = {
  length: number;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
};

export function OtpInput({ length, value, onChange, disabled = false }: OtpInputProps) {
  const inputs = useRef<Array<HTMLInputElement | null>>([]);

  const setDigit = (index: number, digit: string) => {
    const next = (value.padEnd(length, ' ').slice(0, length).split('') as string[]).slice();
    next[index] = digit;
    onChange(next.join('').replace(/ /g, ''));
  };

  return (
    <div className="otp-grid" role="group" aria-label="Verification code">
      {Array.from({ length }, (_, index) => (
        <input
          key={index}
          ref={(element) => {
            inputs.current[index] = element;
          }}
          className="otp-box"
          name={`otp${index}`}
          type="text"
          inputMode="numeric"
          pattern="[0-9]"
          maxLength={1}
          aria-label={`Verification code digit ${index + 1}`}
          autoComplete={index === 0 ? 'one-time-code' : 'off'}
          value={value[index] ?? ''}
          disabled={disabled}
          onChange={(event) => {
            const digit = event.target.value.replace(/\D/g, '').slice(0, 1);
            setDigit(index, digit);
            if (digit && index + 1 < length) inputs.current[index + 1]?.focus();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Backspace' && !value[index] && index > 0) {
              inputs.current[index - 1]?.focus();
            }
          }}
          onPaste={(event) => {
            const pasted = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, length);
            if (!pasted) return;
            event.preventDefault();
            onChange(pasted);
            inputs.current[Math.min(pasted.length, length - 1)]?.focus();
          }}
        />
      ))}
    </div>
  );
}

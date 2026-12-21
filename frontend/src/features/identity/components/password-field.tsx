'use client';

import { useState } from 'react';
import type { UseFormRegisterReturn } from 'react-hook-form';

type PasswordFieldProps = {
  label: string;
  registration: UseFormRegisterReturn;
  autoComplete: 'current-password' | 'new-password';
  error?: string;
  minLength?: number;
  maxLength?: number;
};

export function PasswordField({
  label,
  registration,
  autoComplete,
  error,
  minLength,
  maxLength,
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const inputId = `password-${registration.name}`;

  return (
    <div>
      <label className="field" htmlFor={inputId}>
        {label}
        <div className="password-field">
          <input
            {...registration}
            id={inputId}
            type={visible ? 'text' : 'password'}
            autoComplete={autoComplete}
            minLength={minLength}
            maxLength={maxLength}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${inputId}-error` : undefined}
          />
          <button
            type="button"
            className="password-toggle"
            aria-label={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
            onClick={() => setVisible((current) => !current)}
          >
            {visible ? 'Hide' : 'Show'}
          </button>
        </div>
      </label>
      {error ? (
        <p className="field-help" id={`${inputId}-error`} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

'use client';

import React, { useId } from 'react';
import {
  COUNTRY_DIAL_CODES,
  findCountryOptionByIso,
  formatE164Phone,
  getDefaultCountryIsoForRegion,
  splitPhoneNumber,
} from '@/lib/phone';
import { useRegionStore } from '@/stores/region.store';

export interface PhoneInputProps {
  inputRef?: React.Ref<HTMLInputElement>;
  label?: string;
  value: string;
  onChange: (nextE164: string) => void;
  placeholder?: string;
  error?: string;
  helperText?: string;
  disabled?: boolean;
  required?: boolean;
  defaultIso2?: string;
  className?: string;
}

export function PhoneInput({
  inputRef,
  label = 'Phone Number',
  value,
  onChange,
  placeholder,
  error,
  helperText,
  disabled = false,
  required = false,
  defaultIso2,
  className = '',
}: PhoneInputProps) {
  const inputId = useId();
  const selectId = useId();
  const regionCode = useRegionStore((s) => s.regionCode);
  const fallbackIso = defaultIso2 || getDefaultCountryIsoForRegion(regionCode);

  const { iso2, nationalDigits } = splitPhoneNumber(value, fallbackIso);
  const activeOption = findCountryOptionByIso(iso2);

  const handleCountryChange = (nextIso2: string) => {
    onChange(nationalDigits ? formatE164Phone(nextIso2, nationalDigits) : '');
  };

  const handleDigitsChange = (rawDigits: string) => {
    const clean = rawDigits.replace(/\D/g, '').slice(0, 15);
    onChange(clean ? formatE164Phone(iso2, clean) : '');
  };

  return (
    <div className={`space-y-1.5 ${className}`}>
      {label ? (
        <label
          htmlFor={inputId}
          className="block text-sm font-medium"
          style={{ color: 'var(--token-semantic-colors-text-primary)' }}
        >
          {label}
          {required ? (
            <span
              className="ml-0.5"
              style={{ color: 'var(--token-semantic-colors-feedback-error-text)' }}
            >
              *
            </span>
          ) : null}
        </label>
      ) : null}

      <div
        className="flex items-stretch overflow-hidden rounded-xl border transition-colors"
        style={{
          backgroundColor: 'var(--token-component-colors-input-background)',
          borderColor: error
            ? 'var(--token-semantic-colors-feedback-error-text)'
            : 'var(--token-component-colors-input-border)',
        }}
      >
        <select
          id={selectId}
          aria-label="Country dial code"
          value={activeOption.iso2}
          disabled={disabled}
          onChange={(e) => handleCountryChange(e.target.value)}
          className="shrink-0 border-r bg-transparent px-2.5 py-2 text-sm font-medium outline-none"
          style={{
            minHeight: 'var(--token-semantic-sizes-touch-target-min)',
            borderColor: 'var(--token-semantic-colors-border-default)',
            color: 'var(--token-semantic-colors-text-primary)',
          }}
        >
          {COUNTRY_DIAL_CODES.map((opt) => (
            <option key={opt.iso2} value={opt.iso2}>
              {opt.flag} {opt.dialCode} ({opt.iso2})
            </option>
          ))}
        </select>

        <input
          ref={inputRef}
          id={inputId}
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          value={nationalDigits}
          disabled={disabled}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || helperText ? `${inputId}-message` : undefined}
          onChange={(e) => handleDigitsChange(e.target.value)}
          placeholder={
            placeholder ||
            (activeOption.iso2 === 'IN' ? '9876543210' : 'Enter phone number')
          }
          className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm outline-none tabular-nums"
          style={{
            minHeight: 'var(--token-semantic-sizes-touch-target-min)',
            color: 'var(--token-component-colors-input-text)',
          }}
        />
      </div>

      {error ? (
        <p
          id={`${inputId}-message`}
          role="alert"
          className="text-xs font-medium"
          style={{ color: 'var(--token-semantic-colors-feedback-error-text)' }}
        >
          {error}
        </p>
      ) : helperText ? (
        <p
          id={`${inputId}-message`}
          className="text-xs"
          style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
        >
          {helperText}
        </p>
      ) : null}
    </div>
  );
}

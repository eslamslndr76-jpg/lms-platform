'use client';

import { InputHTMLAttributes, useEffect, useState } from 'react';

interface NumberInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange'> {
  value: number;
  onChange: (value: number) => void;
  /** Allow decimal numbers (defaults to true when `step` contains `.`). */
  allowDecimal?: boolean;
  /** Value emitted & shown on blur when the field is left empty (defaults to `min > 0 ? min : 0`). */
  fallback?: number;
  min?: number | string;
  max?: number | string;
}

const ARABIC_DIGITS = /[٠-٩۰-۹]/g;
function toAsciiDigits(input: string): string {
  return input.replace(ARABIC_DIGITS, (ch) => {
    const code = ch.charCodeAt(0);
    // ٠-٩ = 0x0660..0x0669, ۰-۹ = 0x06F0..0x06F9
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
  });
}

function formatNumber(v: number): string {
  return Number.isFinite(Number(v)) ? String(Number(v)) : '';
}

/**
 * Controlled numeric input that clears an initial `0` on focus, selects
 * existing non-zero values on focus, strips leading zeros while typing, and
 * keeps the field clearable until blur.
 */
export default function NumberInput({
  value,
  onChange,
  allowDecimal,
  fallback,
  min,
  max,
  step,
  onFocus,
  onBlur,
  inputMode,
  ...rest
}: NumberInputProps) {
  const isDecimal = allowDecimal ?? String(step ?? '').includes('.');
  const allowNegative = min !== undefined && Number(min) < 0;
  const defaultFallback =
    fallback !== undefined
      ? fallback
      : min !== undefined && Number.isFinite(Number(min)) && Number(min) > 0
        ? Number(min)
        : 0;

  const [focused, setFocused] = useState(false);
  const [text, setText] = useState(() => formatNumber(value));

  useEffect(() => {
    if (!focused) {
      setText(formatNumber(value));
    }
  }, [value, focused]);

  const handleChange = (rawInput: string) => {
    let s = toAsciiDigits(rawInput).trim();

    if (allowNegative) {
      const neg = s.startsWith('-');
      s = (neg ? '-' : '') + s.slice(neg ? 1 : 0).replace(/[^0-9.]/g, '');
    } else {
      s = s.replace(/[^0-9.]/g, '');
    }

    if (!isDecimal) {
      s = s.replace(/\./g, '');
    } else {
      const dot = s.indexOf('.');
      if (dot !== -1) {
        s = s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, '');
      }
    }

    // Strip leading zeros like "0111" -> "111" while preserving "0" and "0.5".
    s = s.replace(/^(-?)0+(?=\d)/, '$1');

    setText(s);

    if (s === '' || s === '.' || s === '-' || s === '-.') {
      onChange(defaultFallback);
      return;
    }

    const parsed = Number(s);
    if (Number.isFinite(parsed)) {
      onChange(parsed);
    }
  };

  return (
    <input
      {...rest}
      type="text"
      inputMode={inputMode ?? (isDecimal ? 'decimal' : 'numeric')}
      value={text}
      onFocus={(e) => {
        setFocused(true);
        if (text === '0') {
          setText('');
        } else if (text !== '') {
          e.currentTarget.select();
        }
        onFocus?.(e);
      }}
      onChange={(e) => handleChange(e.target.value)}
      onBlur={(e) => {
        setFocused(false);
        if (text === '' || text === '.' || text === '-' || text === '-.') {
          setText(String(defaultFallback));
          onChange(defaultFallback);
        } else {
          const parsed = Number(text);
          const normalized = Number.isFinite(parsed) ? parsed : defaultFallback;
          const clampedMax = max !== undefined && Number.isFinite(Number(max)) && normalized > Number(max)
            ? Number(max)
            : normalized;
          setText(String(clampedMax));
          if (clampedMax !== parsed) onChange(clampedMax);
        }
        onBlur?.(e);
      }}
    />
  );
}

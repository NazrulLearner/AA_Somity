// src/modules/members/components/addMember/PhoneInput.tsx
// Global mobile input: country calling-code selector (BD +880 default,
// QA +974, SA, AE, ... + free "other" code). Emits normalized E.164.
import React, { useEffect, useRef, useState } from 'react';
import {
  PHONE_COUNTRIES, DEFAULT_PHONE_COUNTRY, digitsOnly, stripTrunkZero, parsePhone,
} from '../../utils/phone';

interface PhoneInputProps {
  /** E.164 value, e.g. +8801XXXXXXXXX (legacy 01... also accepted) */
  value: string;
  onChange: (e164: string) => void;
  /** data-field path, used for error-summary jump/focus */
  fieldId?: string;
  hasError?: boolean;
  placeholder?: string;
}

const OTHER = '__other__';

const PhoneInput: React.FC<PhoneInputProps> = ({ value, onChange, fieldId, hasError, placeholder }) => {
  const parsed = parsePhone(value);
  const [countryCode, setCountryCode] = useState<string>(parsed.country?.code || OTHER);
  const [callingCode, setCallingCode] = useState<string>(parsed.callingCode || '880');
  const [national, setNational] = useState<string>(parsed.national || '');
  const lastEmitted = useRef<string>(value || '');

  // Sync when the parent value changes from outside (reset / prefill)
  useEffect(() => {
    if ((value || '') !== lastEmitted.current) {
      const p = parsePhone(value);
      setCountryCode(p.country?.code || OTHER);
      setCallingCode(p.callingCode || '880');
      setNational(p.national || '');
      lastEmitted.current = value || '';
    }
  }, [value]);

  const emit = (code: string, nationalDigits: string) => {
    const cleanNational = stripTrunkZero(digitsOnly(nationalDigits));
    const e164 = cleanNational ? `+${digitsOnly(code)}${cleanNational}` : '';
    lastEmitted.current = e164;
    onChange(e164);
  };

  const selectedCountry = PHONE_COUNTRIES.find((c) => c.code === countryCode);
  const border = hasError
    ? 'border-red-400 focus:border-red-500 focus:ring-red-500/20'
    : 'border-gray-300 focus:border-green-500 focus:ring-green-500/20';
  const base = `block min-h-[44px] rounded-lg border bg-white px-2 py-2 text-sm text-gray-900 shadow-sm outline-none transition focus:ring-2 ${border}`;

  return (
    <div className="flex gap-2">
      <select
        aria-label="দেশের কোড"
        value={countryCode}
        onChange={(e) => {
          const code = e.target.value;
          setCountryCode(code);
          const country = PHONE_COUNTRIES.find((c) => c.code === code);
          const nextCalling = country ? country.callingCode : callingCode;
          if (country) setCallingCode(country.callingCode);
          emit(nextCalling, national);
        }}
        className={`${base} w-[7.5rem] shrink-0 sm:w-40`}
      >
        {PHONE_COUNTRIES.map((c) => (
          <option key={c.code} value={c.code}>
            {c.code} +{c.callingCode}
          </option>
        ))}
        <option value={OTHER}>অন্যান্য…</option>
      </select>

      {countryCode === OTHER && (
        <input
          aria-label="দেশের কলিং কোড"
          inputMode="numeric"
          value={`+${callingCode}`}
          onChange={(e) => {
            const code = digitsOnly(e.target.value).slice(0, 4);
            setCallingCode(code);
            emit(code, national);
          }}
          className={`${base} w-20 shrink-0 text-center`}
          placeholder="+880"
        />
      )}

      <input
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        data-field={fieldId}
        value={national}
        onChange={(e) => {
          // Allow pasting a full international number into the box
          const raw = e.target.value;
          if (raw.trim().startsWith('+') || raw.trim().startsWith('00')) {
            const p = parsePhone(raw);
            setCountryCode(p.country?.code || OTHER);
            setCallingCode(p.callingCode);
            setNational(p.national);
            emit(p.callingCode, p.national);
            return;
          }
          const digits = digitsOnly(raw).slice(0, 15);
          setNational(digits);
          emit(callingCode || DEFAULT_PHONE_COUNTRY.callingCode, digits);
        }}
        onBlur={() => setNational(stripTrunkZero(national))}
        className={`${base} min-w-0 flex-1 px-3 placeholder:text-gray-400`}
        placeholder={placeholder || selectedCountry?.example || 'মোবাইল নম্বর'}
      />
    </div>
  );
};

export default PhoneInput;

// Kolom formulir dengan label, petunjuk, dan pesan salah per kolom (C200 UC-06: kolom wajib
// yang kosong ditandai "Kolom ini wajib diisi"). SDBM-UI-01: tinggi ≥ 48 px, huruf 16 px.
// SDBM-UI-03: pesan salah = warna merah + ikon + teks. Warna dari token.
import { forwardRef, type InputHTMLAttributes } from 'react';
import { Icon } from './icons';

export const INPUT_CLASS =
  'min-h-touch w-full rounded-lg border-2 border-text-muted bg-background px-3 text-base text-text focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary';

const INVALID_CLASS = 'border-danger';

interface FormFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  error?: string;
}

export const FormField = forwardRef<HTMLInputElement, FormFieldProps>(function FormField(
  { id, label, value, onChange, hint, error, className = '', ...rest },
  ref,
) {
  const hintId = hint ? `${id}-petunjuk` : undefined;
  const errorId = error ? `${id}-salah` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      <input
        ref={ref}
        id={id}
        className={`${INPUT_CLASS} ${error ? INVALID_CLASS : ''} ${className}`}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        onChange={(e) => onChange(e.target.value)}
        {...rest}
      />
      {error && (
        <p id={errorId} className="flex items-start gap-1 font-semibold text-danger">
          <Icon name="danger" className="mt-0.5 h-5 w-5 shrink-0" />
          <span>{error}</span>
        </p>
      )}
      {hint && (
        <p id={hintId} className="text-text-muted">
          {hint}
        </p>
      )}
    </div>
  );
});

// Kolom formulir dengan label, petunjuk, dan pesan salah per kolom (C200 UC-06: kolom wajib
// yang kosong ditandai "Kolom ini wajib diisi"). SDBM-UI-01: tinggi ≥ 48 px, huruf 16 px.
// SDBM-UI-03: pesan salah = warna merah + ikon + teks. Warna dari token.
import { forwardRef, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';
import { Icon } from './icons';

export const INPUT_CLASS =
  'min-h-touch w-full rounded-lg border-2 border-text-muted bg-background px-3 text-base text-text transition-colors hover:border-primary focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary disabled:border-line disabled:bg-surface disabled:text-text-muted';

const INVALID_CLASS = 'border-danger';

interface FieldFrameProps {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: (a11y: { 'aria-invalid'?: true; 'aria-describedby'?: string; className: string }) => ReactNode;
}

/** Label di atas, pesan salah dan petunjuk di bawah, dihubungkan lewat aria-describedby. */
function FieldFrame({ id, label, hint, error, children }: FieldFrameProps) {
  const hintId = hint ? `${id}-petunjuk` : undefined;
  const errorId = error ? `${id}-salah` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      {children({
        'aria-invalid': error ? true : undefined,
        'aria-describedby': describedBy,
        className: `${INPUT_CLASS} ${error ? INVALID_CLASS : ''}`,
      })}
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
}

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
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      {({ className: base, ...a11y }) => (
        <input
          ref={ref}
          id={id}
          className={`${base} ${className}`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          {...a11y}
          {...rest}
        />
      )}
    </FieldFrame>
  );
});

interface SelectFieldProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'onChange'> {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  error?: string;
  children: ReactNode;
}

/** F-06: pilihan (mis. kelas, wali kelas) dengan tampilan dan pesan salah yang sama. */
export function SelectField({ id, label, value, onChange, hint, error, children, ...rest }: SelectFieldProps) {
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      {(a11y) => (
        <select id={id} value={value} onChange={(e) => onChange(e.target.value)} {...a11y} {...rest}>
          {children}
        </select>
      )}
    </FieldFrame>
  );
}

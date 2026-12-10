// SDBM-UI-01: tombol minimal 48×48 px, huruf 16 px. Warna dari token.
import type { ButtonHTMLAttributes } from 'react';
import { Link, type LinkProps } from 'react-router';

export type ButtonVariant = 'primary' | 'secondary' | 'danger';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-on-primary border-primary',
  secondary: 'bg-background text-primary border-primary',
  // F-05: tindakan merusak (hapus). Merah, bukan pink (AGENTS.md 5).
  danger: 'bg-background text-danger border-danger',
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
}

const BASE =
  'inline-flex min-h-touch min-w-touch items-center justify-center gap-2 rounded-lg border-2 px-5 text-base font-semibold';

export function Button({ variant = 'primary', className = '', type = 'button', ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={`${BASE} disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTS[variant]} ${className}`}
      {...rest}
    />
  );
}

/** F-10: tautan berpenampilan tombol (mis. "Absen Masuk" di S02 menuju S03). */
export function ButtonLink({ variant = 'primary', className = '', ...rest }: LinkProps & { variant?: ButtonVariant }) {
  return <Link className={`${BASE} no-underline ${VARIANTS[variant]} ${className}`} {...rest} />;
}

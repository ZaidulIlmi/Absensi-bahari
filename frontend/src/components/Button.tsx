// SDBM-UI-01: tombol minimal 48×48 px, huruf 16 px. Warna dari token.
// R-39: hover, ditekan, dan nonaktif dibedakan (warna + bentuk: turun 1 px saat ditekan, pudar saat nonaktif).
import type { ButtonHTMLAttributes } from 'react';
import { Link, type LinkProps } from 'react-router';

export type ButtonVariant = 'primary' | 'secondary' | 'danger';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-on-primary border-primary hover:brightness-110',
  secondary: 'bg-background text-primary border-primary hover:bg-primary-soft disabled:hover:bg-background',
  // F-05: tindakan merusak (hapus). Merah, bukan pink (AGENTS.md 5).
  danger: 'bg-background text-danger border-danger hover:bg-danger hover:text-on-primary disabled:hover:bg-background disabled:hover:text-danger',
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
}

const BASE =
  'inline-flex min-h-touch min-w-touch items-center justify-center gap-2 rounded-lg border-2 px-5 text-base font-bold ' +
  'transition-[background-color,color,filter,transform] duration-150 active:translate-y-px';

const DISABLED = 'disabled:translate-y-0 disabled:opacity-50 disabled:hover:brightness-100';

export function Button({ variant = 'primary', className = '', type = 'button', ...rest }: ButtonProps) {
  return <button type={type} className={`${BASE} ${DISABLED} ${VARIANTS[variant]} ${className}`} {...rest} />;
}

/** F-10: tautan berpenampilan tombol (mis. "Absen Masuk" di S02 menuju S03). */
export function ButtonLink({ variant = 'primary', className = '', ...rest }: LinkProps & { variant?: ButtonVariant }) {
  return <Link className={`${BASE} no-underline ${VARIANTS[variant]} ${className}`} {...rest} />;
}

'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ComponentProps, ReactNode } from 'react';

type Props = Omit<ComponentProps<typeof Link>, 'href' | 'className' | 'children'> & {
  href: string;
  /** الرابط نشط عند التطابق التام فقط، لا للصفحات تحته */
  end?: boolean;
  className?: string | ((state: { isActive: boolean }) => string);
  children?: ReactNode | ((state: { isActive: boolean }) => ReactNode);
};

/** رابط يعرف أنه يشير إلى الصفحة الحالية (للقوائم والتبويبات). */
export function NavLink({ href, end = false, className, children, ...rest }: Props) {
  const pathname = decodeURI(usePathname());
  const isActive = pathname === href || (!end && pathname.startsWith(href === '/' ? href : `${href}/`));
  const state = { isActive };
  return (
    <Link
      {...rest}
      href={href}
      aria-current={isActive ? 'page' : undefined}
      className={typeof className === 'function' ? className(state) : className}
    >
      {typeof children === 'function' ? children(state) : children}
    </Link>
  );
}

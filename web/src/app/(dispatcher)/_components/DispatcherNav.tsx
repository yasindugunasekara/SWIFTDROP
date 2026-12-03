'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, useSyncExternalStore } from 'react';
import { clearAuthSession, getStoredUser, subscribeAuth } from '../../../lib/auth';

const navigation = [
  { href: '/dispatch', label: 'Dispatch', icon: 'M1 3h15v13H1zM16 8h4l3 3v5h-7zM5.5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM18.5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z' },
  { href: '/exceptions', label: 'Exceptions', icon: 'M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z' },
  { href: '/account-applications', label: 'Account approvals', icon: 'M9 5H5v16h14V5h-4M9 3h6v4H9ZM8 13l2 2 5-5' },
  { href: '/config', label: 'Pricing & zones', icon: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6' },
  { href: '/analytics', label: 'Analytics', icon: 'M4 3v18h17M9 17v-5M14 17V8M19 17V4' },
];

export default function DispatcherNav({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const user = useSyncExternalStore(subscribeAuth, getStoredUser, () => null);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState('');

  async function signOut() {
    setSigningOut(true);
    setError('');
    try {
      await clearAuthSession();
      window.location.assign('/login');
    } catch {
      setSigningOut(false);
      setError('Unable to sign out. Check your connection and retry.');
    }
  }

  return (
    <div className="min-h-screen bg-white text-slate-800 antialiased lg:flex">
      <aside className="flex flex-col border-b border-slate-100 bg-white p-4 print:hidden lg:sticky lg:top-0 lg:h-screen lg:w-60 lg:flex-shrink-0 lg:overflow-y-auto lg:border-b-0 lg:border-r lg:p-6">
        <Link href="/dispatch" className="mb-4 text-2xl font-black tracking-tight text-slate-900 lg:mb-8">
          swiftdrop<span className="text-[#ff6600]">.</span>
        </Link>
        <nav aria-label="Dispatcher navigation" className="flex gap-1.5 overflow-x-auto lg:flex-col">
          {navigation.map(({ href, label, icon }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={`flex items-center gap-3 whitespace-nowrap rounded-2xl px-4 py-3 text-sm font-bold transition-colors ${
                  active ? 'bg-[#ff6600] text-white' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <svg aria-hidden="true" className="h-5 w-5 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d={icon} />
                </svg>
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-100 pt-4 lg:mt-auto lg:block">
          {user && <p className="truncate text-xs font-bold text-slate-700 lg:mb-3" title={user.email}>{user.fullName || user.email}</p>}
          <button
            type="button"
            onClick={() => void signOut()}
            disabled={signingOut}
            className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 transition-colors hover:border-[#ff6600] hover:text-[#ff6600] disabled:opacity-50 lg:w-full"
          >
            {signingOut ? 'Signing out...' : 'Sign out'}
          </button>
        </div>
        {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
      </aside>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

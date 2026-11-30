
'use client';

import Link from 'next/link';
import { useSyncExternalStore } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { getStoredUser, clearAuthSession, subscribeAuth, dashboardFor } from '../../lib/auth';

const sections = [
  ['services', 'Services'],
  ['process', 'How it works'],
  ['coverage', 'Coverage'],
  ['pricing', 'Pricing'],
  ['tracking', 'Track a parcel'],
] as const;

export default function Navbar() {
  const pathname = usePathname() ?? '';
  const router = useRouter();
  const user = useSyncExternalStore(subscribeAuth, getStoredUser, () => null);

  // Remove the public marketing navbar completely when inside any dashboard route
  const isDashboardRoute = ['/admin', '/booking', '/history', '/tasks', '/portal', '/webhooks', '/dispatch', '/analytics', '/inbox', '/config', '/exceptions'].some(
    (prefix) => pathname === prefix || pathname.startsWith(prefix + '/')
  );

  const isAuthRoute = ['/login', '/register', '/auth/callback', '/approval', '/forgot-password', '/reset-password', '/account-applications'].includes(pathname);

  if (isDashboardRoute || isAuthRoute) {
    return null;
  }

  const handleLogout = async () => {
    try { await clearAuthSession(); router.replace('/login'); }
    catch { alert('Unable to sign out securely. Check your connection and retry.'); }
  };

  return (
    <div className="w-full fixed top-0 left-0 right-0 z-50 bg-white border-b border-stone-200 pointer-events-none">
      <header className="max-w-6xl mx-auto flex items-center justify-between bg-white px-5 sm:px-7 py-2.5 sm:py-3  transition-all pointer-events-auto">
        {/* Brand Logo */}
        <div className="flex items-center">
          <Link href="/" className="flex items-center no-underline group">
            <span className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight transition-transform group-hover:scale-[1.01]">
              swiftdrop<span className="text-[#ff6600]">.</span>
            </span>
          </Link>
        </div>

        <nav aria-label="Homepage sections" className="hidden lg:flex items-center gap-5">
          {sections.map(([id, label]) => <a key={id} href={`/#${id}`} className="text-sm font-semibold hover:text-orange-700">{label}</a>)}
        </nav>
        <details className="relative ml-auto mr-3 lg:hidden">
          <summary className="cursor-pointer rounded px-2 py-2 text-sm font-semibold">Menu</summary>
          <nav aria-label="Homepage sections" className="absolute right-0 top-full grid w-44 rounded-md border bg-white p-2 shadow-md">
            {sections.map(([id, label]) => <a key={id} href={`/#${id}`} className="rounded px-3 py-2 hover:bg-stone-100" onClick={event => {
              event.currentTarget.closest('details')?.removeAttribute('open');
            }}>{label}</a>)}
          </nav>
        </details>

        {/* Right Action: login only */}
        <div className="flex items-center gap-3">
          {user ? (
            <div className="flex items-center gap-3">
              <span className="hidden lg:block max-w-32 truncate text-xs text-slate-600" title={`${user.fullName} (${user.role})`}>
                {user.fullName}<span className="block font-semibold text-orange-600">{user.role.charAt(0) + user.role.slice(1).toLowerCase()}</span>
              </span>
              <Link
                href={dashboardFor(user)}
                className="px-4 py-1.5 text-xs sm:text-sm font-bold text-white bg-[#a43d0e] hover:bg-[#80300c] rounded-md shadow-sm transition-all"
              >
                {user.application && user.application.status !== 'APPROVED' ? 'Approval status' : ({ CUSTOMER: 'Book delivery', COURIER: 'My tasks', MERCHANT: 'Merchant portal', DISPATCHER: 'Dispatch', ADMIN: 'Administration' }[user.role])} &rarr;
              </Link>
              <button
                onClick={handleLogout}
                className="px-4 py-1.5 text-xs sm:text-sm font-bold text-white bg-[#a43d0e] hover:bg-[#80300c] rounded-md shadow-sm transition-all cursor-pointer"
              >
                Logout
              </button>
            </div>
          ) : (
            <Link
              href="/login"
              className="px-4 py-1.5 text-xs sm:text-sm font-bold text-white bg-[#a43d0e] hover:bg-[#80300c] rounded-md shadow-sm transition-all"
            >
              Sign in
            </Link>
          )}
        </div>
      </header>
    </div>
  );
}

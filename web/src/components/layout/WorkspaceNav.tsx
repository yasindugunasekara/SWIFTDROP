'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { clearAuthSession, getStoredUser, subscribeAuth } from '../../lib/auth';

export interface WorkspaceLink { href: string; label: string; icon: string }

/** Sidebar shared by the staff and merchant workspaces. The first link is the workspace home. */
export default function WorkspaceNav({ label, links, status, children }: {
  label: string; links: WorkspaceLink[]; status?: ReactNode; children: ReactNode;
}) {
  const pathname = usePathname() ?? '';
  // Detail pages keep their section highlighted; the most specific link wins.
  const activeHref = links.map(({ href }) => href).filter((href) => pathname === href || pathname.startsWith(href + '/'))
    .sort((a, b) => b.length - a.length)[0];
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
        <Link href={links[0].href} className="mb-4 text-2xl font-black tracking-tight text-slate-900 lg:mb-8">
          swiftdrop<span className="text-[#ff6600]">.</span>
        </Link>
        {status}
        <nav aria-label={label} className="flex gap-1.5 overflow-x-auto lg:flex-col">
          {links.map(({ href, label, icon }) => {
            const active = href === activeHref;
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

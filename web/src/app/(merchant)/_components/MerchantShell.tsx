'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import LoadingState from '../../../components/ui/LoadingState';
import WorkspaceNav from '../../../components/layout/WorkspaceNav';
import { merchantApi, type MerchantProfile } from './merchant-api';
import { OnboardingBanner } from './OnboardingPanel';

const navigation = [
  { href: '/portal', label: 'Orders', icon: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4' },
  { href: '/portal/api-keys', label: 'API keys', icon: 'M15 7a2 2 0 0 1 2 2m4 0a6 6 0 0 1-7.7 5.7L11 17H9v2H7v2H4a1 1 0 0 1-1-1v-2.6a1 1 0 0 1 .3-.7l6-6A6 6 0 1 1 21 9z' },
  { href: '/webhooks', label: 'Webhooks', icon: 'M13 10V3L4 14h7v7l9-11h-7z' },
  { href: '/portal/account', label: 'Account', icon: 'M3 21h18M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16M9 7h1M14 7h1M9 11h1M14 11h1M10 21v-5h4v5' },
];
const STATUS = {
  APPROVED: { label: 'Approved', dot: 'bg-emerald-500' },
  PENDING: { label: 'Pending approval', dot: 'bg-amber-500' },
  REJECTED: { label: 'Not approved', dot: 'bg-red-500' },
};

const MerchantContext = createContext<{ merchant: MerchantProfile; refresh: () => void } | null>(null);
export function useMerchant() {
  const value = useContext(MerchantContext);
  if (!value) throw new Error('useMerchant must be used inside MerchantShell');
  return value;
}

export default function MerchantShell({ children }: { children: ReactNode }) {
  const [merchant, setMerchant] = useState<MerchantProfile | null>(null);
  const [error, setError] = useState('');
  const refresh = useCallback(() => {
    merchantApi.profile()
      .then((res) => { setMerchant(res.merchant); setError(''); })
      .catch((e) => setError(e instanceof Error ? e.message : 'Unable to load your merchant profile.'));
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const status = merchant && (
    <div className="mb-4 flex items-center gap-2 rounded-2xl border border-orange-200 bg-orange-50 px-3 py-2">
      <span className={`h-2.5 w-2.5 flex-shrink-0 rounded-full ${STATUS[merchant.status].dot}`} />
      <div className="min-w-0">
        <p className="truncate text-xs font-black text-slate-900">{merchant.name}</p>
        <p className="text-[11px] font-bold text-[#c2410c]">{STATUS[merchant.status].label}</p>
      </div>
    </div>
  );

  return (
    <WorkspaceNav label="Merchant navigation" links={navigation} status={status}>
      {error && (
        <p role="alert" className="m-4 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 sm:m-8">
          {error} <button type="button" onClick={refresh} className="ml-2 font-bold underline">Retry</button>
        </p>
      )}
      {merchant
        ? <MerchantContext.Provider value={{ merchant, refresh }}>{children}</MerchantContext.Provider>
        : !error && <LoadingState label="Loading your business..." />}
    </WorkspaceNav>
  );
}

export function MerchantPage({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  const { merchant, refresh } = useMerchant();
  return (
    <main className="flex flex-col gap-6 p-4 sm:p-8">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">{title}</h1>
        <p className="mt-0.5 text-sm text-slate-500">{description}</p>
      </div>
      <OnboardingBanner merchant={merchant} onRefresh={refresh} />
      {children}
    </main>
  );
}

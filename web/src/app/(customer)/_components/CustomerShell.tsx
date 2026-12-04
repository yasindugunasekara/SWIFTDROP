'use client';

import { useSyncExternalStore, type ReactNode } from 'react';
import Link from 'next/link';
import CustomerProfileMenu from '../../../components/layout/CustomerProfileMenu';
import WorkspaceNav from '../../../components/layout/WorkspaceNav';
import CourierNav from '../../(courier)/_components/CourierNav';
import { dashboardFor, getStoredUser, subscribeAuth } from '../../../lib/auth';

const navigation = [
  { href: '/booking', label: 'Send a parcel', icon: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4' },
  { href: '/history', label: 'My deliveries', icon: 'M12 8v4l3 3m6-3a9 9 0 1 1-18 0 9 9 0 0 1 18 0z' },
  { href: '/inbox', label: 'Notifications', icon: 'M15 17h5l-1.4-1.4A2 2 0 0 1 18 14.2V11a6 6 0 1 0-12 0v3.2a2 2 0 0 1-.6 1.4L4 17h5m6 0v1a3 3 0 1 1-6 0v-1' },
];

export default function CustomerShell({ children }: { children: ReactNode }) {
  const user = useSyncExternalStore(subscribeAuth, getStoredUser, () => null);
  if (user?.role === 'COURIER') return <CourierNav>{children}</CourierNav>;
  // Notifications and the assistant are also open to other roles, which have their own workspace.
  if (user && user.role !== 'CUSTOMER') {
    return (
      <>
        <Link href={dashboardFor(user)} className="inline-block px-4 pt-6 text-sm font-bold text-[#c2410c] underline sm:px-8">Back to your workspace</Link>
        {children}
      </>
    );
  }
  return <WorkspaceNav label="Customer navigation" links={navigation} status={<CustomerProfileMenu />}>{children}</WorkspaceNav>;
}

import WorkspaceNav from '../../../components/layout/WorkspaceNav';

const navigation = [
  { href: '/dispatch', label: 'Dispatch', icon: 'M1 3h15v13H1zM16 8h4l3 3v5h-7zM5.5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM18.5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z' },
  { href: '/exceptions', label: 'Exceptions', icon: 'M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z' },
  { href: '/account-applications', label: 'Account approvals', icon: 'M9 5H5v16h14V5h-4M9 3h6v4H9ZM8 13l2 2 5-5' },
  { href: '/config', label: 'Pricing & zones', icon: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6' },
  { href: '/analytics', label: 'Analytics', icon: 'M4 3v18h17M9 17v-5M14 17V8M19 17V4' },
];

export default function DispatcherNav({ children }: { children: React.ReactNode }) {
  return <WorkspaceNav label="Dispatcher navigation" links={navigation}>{children}</WorkspaceNav>;
}

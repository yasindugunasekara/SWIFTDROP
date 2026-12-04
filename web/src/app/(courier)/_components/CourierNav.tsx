import WorkspaceNav from '../../../components/layout/WorkspaceNav';

const navigation = [
  { href: '/tasks', label: 'My deliveries', icon: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4' },
  { href: '/inbox', label: 'Notifications', icon: 'M15 17h5l-1.4-1.4A2 2 0 0 1 18 14.2V11a6 6 0 1 0-12 0v3.2a2 2 0 0 1-.6 1.4L4 17h5m6 0v1a3 3 0 1 1-6 0v-1' },
];

export default function CourierNav({ children }: { children: React.ReactNode }) {
  return <WorkspaceNav label="Courier navigation" links={navigation}>{children}</WorkspaceNav>;
}

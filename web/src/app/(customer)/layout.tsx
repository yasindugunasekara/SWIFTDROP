// This workspace renders only after the browser verifies its private session.
// It cannot participate in validation of an unauthenticated prefetched shell.
import CustomerShell from './_components/CustomerShell';
export const instant = false;

export default function CustomerLayout({ children }: { children: React.ReactNode }) {
  return <CustomerShell>{children}</CustomerShell>;
}

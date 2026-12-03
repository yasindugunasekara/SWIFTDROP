// This workspace renders only after the browser verifies its private session.
// It cannot participate in validation of an unauthenticated prefetched shell.
import DispatcherNav from './_components/DispatcherNav';
export const instant = false;

export default function DispatcherLayout({ children }: { children: React.ReactNode }) {
  return <DispatcherNav>{children}</DispatcherNav>;
}

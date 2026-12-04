// This workspace renders only after the browser verifies its private session.
// It cannot participate in validation of an unauthenticated prefetched shell.
import MerchantShell from './_components/MerchantShell';
export const instant = false;

export default function MerchantLayout({ children }: { children: React.ReactNode }) {
  return <MerchantShell>{children}</MerchantShell>;
}

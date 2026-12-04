// This workspace renders only after the browser verifies its private session.
// It cannot participate in validation of an unauthenticated prefetched shell.
import CourierNav from './_components/CourierNav';
export const instant = false;

export default function CourierLayout({ children }: { children: React.ReactNode }) {
  return <CourierNav>{children}</CourierNav>;
}

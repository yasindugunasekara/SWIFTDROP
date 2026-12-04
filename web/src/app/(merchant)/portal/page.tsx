import { MerchantPage } from '../_components/MerchantShell';
import OrdersPanel from '../_components/OrdersPanel';
export const instant = false;

export default function Page() {
  return <MerchantPage title="Orders" description="Every order created here or through your API key."><OrdersPanel /></MerchantPage>;
}

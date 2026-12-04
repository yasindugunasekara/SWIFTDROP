import { MerchantPage } from '../_components/MerchantShell';
import WebhooksPanel from '../_components/WebhooksPanel';
export const instant = false;

export default function Page() {
  return <MerchantPage title="Webhooks" description="Notify your store automatically when a parcel's status changes."><WebhooksPanel /></MerchantPage>;
}

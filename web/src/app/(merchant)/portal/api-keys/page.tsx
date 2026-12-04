import { MerchantPage } from '../../_components/MerchantShell';
import CredentialsPanel from '../../_components/CredentialsPanel';
export const instant = false;

export default function Page() {
  return <MerchantPage title="API keys" description="Connect your store to SwiftDrop."><CredentialsPanel /></MerchantPage>;
}

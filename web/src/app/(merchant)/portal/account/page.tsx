import { MerchantPage } from '../../_components/MerchantShell';
import OnboardingPanel from '../../_components/OnboardingPanel';
export const instant = false;

export default function Page() {
  return <MerchantPage title="Account" description="Your approval status and business details."><OnboardingPanel /></MerchantPage>;
}

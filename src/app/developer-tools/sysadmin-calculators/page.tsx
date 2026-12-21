import { buildToolMetadata } from "@/lib/toolSeo";
import SysadminCalculatorsClient from "@/components/developer/sysadmin-calculators/SysadminCalculatorsClient";

export const metadata = buildToolMetadata("sysadmin-calculators");

export default function SysadminCalculatorsPage() {
  return <SysadminCalculatorsClient />;
}

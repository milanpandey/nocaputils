import { buildToolMetadata } from "@/lib/toolSeo";
import UnitCalculatorClient from "@/components/workplace/unit-calculator/UnitCalculatorClient";

export const metadata = buildToolMetadata("unit-calculator");

export default function UnitCalculatorPage() {
  return <UnitCalculatorClient />;
}

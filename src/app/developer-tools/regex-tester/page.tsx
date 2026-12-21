import { buildToolMetadata } from "@/lib/toolSeo";
import RegexTesterClient from "@/components/developer/regex-tester/RegexTesterClient";

export const metadata = buildToolMetadata("regex-tester", {
  title: "Regex Tester & Cheat Sheet — Free Online Regular Expression Tool",
  description:
    "Test regular expressions in real-time with syntax-highlighted matches, capture group breakdown, and a built-in cheat sheet. 100% private, in-browser.",
  keywords: [
    "regex tester",
    "regular expression tester",
    "regex cheat sheet",
    "capture groups",
    "regex matcher",
    "javascript regex",
  ],
});

export default function RegexTesterPage() {
  return <RegexTesterClient />;
}

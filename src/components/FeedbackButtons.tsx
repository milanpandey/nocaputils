"use client";

import { usePathname } from "next/navigation";
import { FEATURE_REQUEST_URL, getFeedbackUrlForPath } from "@/lib/constants";

export default function FeedbackButtons() {
  const pathname = usePathname();
  const feedbackUrl = getFeedbackUrlForPath(pathname);

  return (
    <div className="feedback-tab-group" aria-label="Site feedback">
      <a
        href={feedbackUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="feedback-tab feedback-tab--feedback"
        aria-label="Give feedback on this tool"
      >
        Feedback
      </a>
      <a
        href={FEATURE_REQUEST_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="feedback-tab feedback-tab--feature"
        aria-label="Request a new feature"
      >
        Feature&nbsp;Request
      </a>
    </div>
  );
}

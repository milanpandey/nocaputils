"use client";

import gsap from "gsap";
import { Flip } from "gsap/Flip";
import { SplitText } from "gsap/SplitText";
import { useGSAP } from "@gsap/react";

if (typeof window !== "undefined") {
  gsap.registerPlugin(useGSAP, Flip, SplitText);
  gsap.defaults({ ease: "power3.out", duration: 0.22 });
}

export const MOTION = {
  micro: 0.12,
  short: 0.22,
  long: 0.42,
  out: "power3.out",
  in: "power2.in",
  inOut: "power2.inOut",
  stagger: {
    rows: 0.03,
    blocks: 0.08,
    max: 0.5,
  },
} as const;

export { gsap, Flip, SplitText, useGSAP };

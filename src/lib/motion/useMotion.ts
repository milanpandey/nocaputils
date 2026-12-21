"use client";

import type { RefObject } from "react";
import { gsap, useGSAP } from "./gsap";

export function useMotion(
  setup: (ctx: { reduce: boolean }) => void | (() => void),
  deps: unknown[],
  scope: RefObject<HTMLElement | null>
) {
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(
        {
          full: "(prefers-reduced-motion: no-preference)",
          reduce: "(prefers-reduced-motion: reduce)",
        },
        (context) => {
          const reduce = Boolean(context.conditions?.reduce);
          return setup({ reduce });
        }
      );
      return () => mm.revert();
    },
    { scope, dependencies: deps, revertOnUpdate: true }
  );
}

"use client";

import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";
import { Flip, gsap, MOTION } from "./gsap";

/**
 * Smoothly re-flows grid/list items when filtering, sorting, or reordering.
 * Call `capture()` immediately before updating the state that changes `key`.
 */
export function useFlipList<T>(
  container: RefObject<HTMLElement | null>,
  key: T
) {
  const flipState = useRef<Flip.FlipState | null>(null);

  const capture = useCallback(() => {
    if (typeof window === "undefined" || !container.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const children = container.current.children;
    if (children.length === 0 || children.length > 120) return;
    flipState.current = Flip.getState(children);
  }, [container]);

  useLayoutEffect(() => {
    const state = flipState.current;
    if (!state) return;
    flipState.current = null;
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    Flip.from(state, {
      duration: MOTION.short,
      ease: MOTION.out,
      absolute: false,
      nested: true,
      prune: true,
      onEnter: (els) =>
        gsap.fromTo(
          els,
          { opacity: 0, y: 8 },
          {
            opacity: 1,
            y: 0,
            duration: MOTION.short,
            stagger: { each: MOTION.stagger.rows, from: "start" },
            clearProps: "transform",
          }
        ),
      onLeave: (els) =>
        gsap.to(els, { opacity: 0, duration: MOTION.micro }),
    });
  }, [key]);

  return capture;
}

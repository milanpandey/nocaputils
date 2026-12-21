"use client";

import { useRef } from "react";
import { useMotion } from "@/lib/motion/useMotion";
import { gsap, MOTION } from "@/lib/motion/gsap";

export default function HeroHeadline() {
  const headingRef = useRef<HTMLHeadingElement>(null);

  useMotion(
    ({ reduce }) => {
      if (reduce || !headingRef.current) return;
      const chunks = headingRef.current.querySelectorAll("[data-hero-chunk]");
      const mark = headingRef.current.querySelector("[data-hero-mark]");

      const tl = gsap.timeline();
      tl.from(chunks, {
        y: 22,
        opacity: 0,
        duration: MOTION.long,
        ease: MOTION.out,
        stagger: MOTION.stagger.blocks,
        clearProps: "transform,opacity",
      });
      if (mark) {
        tl.fromTo(
          mark,
          { rotate: 0 },
          {
            rotate: -1.6,
            duration: MOTION.short,
            ease: MOTION.out,
            clearProps: "transform",
          },
          "-=0.22"
        );
      }
      return () => {
        tl.kill();
      };
    },
    [],
    headingRef
  );

  return (
    <h1
      ref={headingRef}
      className="text-4xl font-black uppercase leading-[1.12] tracking-[-0.04em] text-[var(--text-main)] sm:text-6xl lg:text-[4.75rem]"
      style={{ overflowWrap: "break-word", minWidth: 0 }}
    >
      <span data-hero-chunk className="inline-block">
        Drop a file.
      </span>{" "}
      <span data-hero-chunk className="inline-block">
        It stays{" "}
        <span data-hero-mark className="nc-tilt-mark">
          here
        </span>
        .
      </span>
    </h1>
  );
}

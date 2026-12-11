"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Smoothly paces bursty SSE text deltas via requestAnimationFrame so streaming
 * prose glides across the viewport instead of jumping in large chunks.
 */
export function useSmoothText(targetText: string, active: boolean): string {
  const [displayedLength, setDisplayedLength] = useState(active ? 0 : targetText.length);
  const targetLenRef = useRef(targetText.length);

  useEffect(() => {
    targetLenRef.current = targetText.length;
  }, [targetText.length]);

  useEffect(() => {
    if (!active) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let raf = 0;
    const step = () => {
      setDisplayedLength((prev) => {
        const goal = targetLenRef.current;
        if (reducedMotion) return goal;
        if (prev >= goal) return goal;
        const remaining = goal - prev;
        // Reveal faster when a large buffer accumulates, gentle 2-char glide on small drips.
        const delta = Math.max(2, Math.ceil(remaining * 0.22));
        return Math.min(goal, prev + delta);
      });
      raf = window.requestAnimationFrame(step);
    };

    raf = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(raf);
  }, [active]);

  if (!active) return targetText;
  return targetText.slice(0, Math.min(displayedLength, targetText.length));
}

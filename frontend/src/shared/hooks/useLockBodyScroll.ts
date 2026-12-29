import { useEffect } from "react";

export default function useLockBodyScroll(locked: boolean) {
  useEffect(() => {
    if (!locked) return;

    const body = document.body;
    const originalOverflow = body.style.overflow;
    const originalPaddingRight = body.style.paddingRight;

    // Calculate scrollbar width to avoid layout shift when hiding it
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    try {
      if (scrollbarWidth > 0) {
        body.style.paddingRight = `${scrollbarWidth}px`;
      }
      body.style.overflow = "hidden";
    } catch (e) {
      // ignore if DOM read-only or other failures
    }

    return () => {
      try {
        body.style.overflow = originalOverflow || "";
        body.style.paddingRight = originalPaddingRight || "";
      } catch (e) {
        // ignore
      }
    };
  }, [locked]);
}

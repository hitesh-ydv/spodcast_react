import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const VIEWPORT_PADDING = 8;
const GAP = 8;
const SHOW_DELAY_MS = 90;

export default function Tooltip({
  content,
  placement = "top",
  children,
  className = "",
}) {
  const triggerRef = useRef(null);
  const tooltipRef = useRef(null);
  const timerRef = useRef(null);

  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState({
    top: 0,
    left: 0,
    actualPlacement: placement,
    ready: false,
  });

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const hide = useCallback(() => {
    clearTimer();
    setOpen(false);
    setCoords((prev) => (prev.ready ? { ...prev, ready: false } : prev));
  }, [clearTimer]);

  const scheduleShow = useCallback(() => {
    clearTimer();
    timerRef.current = setTimeout(() => {
      setOpen(true);
    }, SHOW_DELAY_MS);
  }, [clearTimer]);

  // Clean up timer on unmount
  useEffect(() => clearTimer, [clearTimer]);

  // Hide immediately if content disappears
  useEffect(() => {
    if (!content) hide();
  }, [content, hide]);

  // Dismiss on scroll (any container), resize, window blur, or Escape
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e) => {
      if (e.key === "Escape") hide();
    };

    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide, { passive: true });
    window.addEventListener("blur", hide);
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
      window.removeEventListener("blur", hide);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, hide]);

  // Measure and clamp inside viewport, auto-flipping top <-> bottom
  useLayoutEffect(() => {
    if (!open) return;
    const triggerEl = triggerRef.current;
    const tipEl = tooltipRef.current;
    if (!triggerEl || !tipEl) return;

    const rect = triggerEl.getBoundingClientRect();
    const tipRect = tipEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // If trigger is off-screen or hidden, close immediately
    if (rect.width === 0 && rect.height === 0) {
      hide();
      return;
    }

    const spaceAbove = rect.top - VIEWPORT_PADDING - GAP;
    const spaceBelow = vh - rect.bottom - VIEWPORT_PADDING - GAP;

    let actualPlacement = placement;
    if (placement === "top" && tipRect.height > spaceAbove && spaceBelow > spaceAbove) {
      actualPlacement = "bottom";
    } else if (
      placement === "bottom" &&
      tipRect.height > spaceBelow &&
      spaceAbove > spaceBelow
    ) {
      actualPlacement = "top";
    }

    let top =
      actualPlacement === "top"
        ? rect.top - tipRect.height - GAP
        : rect.bottom + GAP;

    // Final vertical clamp for ultra-short viewports
    top = Math.max(
      VIEWPORT_PADDING,
      Math.min(vh - tipRect.height - VIEWPORT_PADDING, top)
    );

    // Center horizontally, then clamp inside viewport bounds
    const rawLeft = rect.left + rect.width / 2 - tipRect.width / 2;
    const left = Math.max(
      VIEWPORT_PADDING,
      Math.min(vw - tipRect.width - VIEWPORT_PADDING, rawLeft)
    );

    setCoords({
      top: Math.round(top),
      left: Math.round(left),
      actualPlacement,
      ready: true,
    });
  }, [open, placement, content, hide]);

  if (!content) return children;

  const handlePointerEnter = (e) => {
    if (e.pointerType === "touch") return;
    scheduleShow();
  };

  const handleFocus = (e) => {
    // Only show tooltip for keyboard focus — never after mouse click
    if (e.target && typeof e.target.matches === "function") {
      try {
        if (!e.target.matches(":focus-visible")) return;
      } catch {
        return;
      }
    }
    setOpen(true);
  };

  return (
    <>
      <span
        ref={triggerRef}
        className={`inline-flex items-center justify-center ${className}`}
        onPointerEnter={handlePointerEnter}
        onPointerLeave={hide}
        onPointerDownCapture={hide}
        onClickCapture={hide}
        onFocus={handleFocus}
        onBlur={hide}
      >
        {children}
      </span>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={tooltipRef}
            role="tooltip"
            style={{
              position: "fixed",
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              opacity: coords.ready ? 1 : 0,
              zIndex: 99990,
            }}
            className={`studio-tooltip-portal ${
              coords.actualPlacement === "bottom" ? "is-bottom" : "is-top"
            } ${coords.ready ? "is-visible" : ""}`}
          >
            {content}
          </div>,
          document.body
        )}
    </>
  );
}

import { useRef, useState, useEffect, useCallback } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRecent } from "@/context/RecentContext";
import ConfirmModal from "@/components/ConfirmModal";

export default function ScrollContainer({
  title,
  subtitle,
  actionLabel,
  onAction,
  headerAction = null,
  children,
  icons = true,
  direction = "row",
  clear = false,
  className = "",
}) {
  const scrollRef = useRef(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [showClearModal, setShowClearModal] = useState(false);

  const { clearRecent } = useRecent();

  const updateScrollButtons = useCallback(() => {
    const el = scrollRef.current;
    if (!el || direction !== "row") return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    setCanScrollLeft(scrollLeft > 8);
    setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 8);
  }, [direction]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || direction !== "row") return;

    updateScrollButtons();
    el.addEventListener("scroll", updateScrollButtons, { passive: true });
    window.addEventListener("resize", updateScrollButtons, { passive: true });

    let ro;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(updateScrollButtons);
      ro.observe(el);
    }

    return () => {
      el.removeEventListener("scroll", updateScrollButtons);
      window.removeEventListener("resize", updateScrollButtons);
      if (ro) ro.disconnect();
    };
  }, [children, direction, updateScrollButtons]);

  const scroll = (dir) => {
    const el = scrollRef.current;
    if (!el) return;
    const amount = Math.max(260, el.clientWidth * 0.72);
    el.scrollBy({
      left: dir === "left" ? -amount : amount,
      behavior: "smooth",
    });
  };

  const handleClearAll = async () => {
    await clearRecent();
    setShowClearModal(false);
  };

  return (
    <section className={`relative w-full min-w-0 ${className}`}>
      {(title || clear || actionLabel || headerAction) && (
        <div className="flex items-end justify-between gap-4 px-3.5 sm:px-5 md:px-6 2xl:px-8 mb-2">
          <div className="min-w-0">
            {title && (
              <h2 className="text-lg sm:text-xl md:text-[22px] 2xl:text-2xl font-bold tracking-tight text-white truncate">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="text-xs text-[#b3b3b3] mt-0.5 truncate">{subtitle}</p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {headerAction}
            {actionLabel && onAction && (
              <button
                type="button"
                onClick={onAction}
                className="text-xs font-bold text-[#b3b3b3] hover:text-white hover:underline transition cursor-pointer px-1.5 py-1"
              >
                {actionLabel}
              </button>
            )}
            {clear && (
              <button
                type="button"
                onClick={() => setShowClearModal(true)}
                className="text-xs font-bold text-[#b3b3b3] hover:text-white transition cursor-pointer px-1.5 py-1"
              >
                Clear all
              </button>
            )}
          </div>
        </div>
      )}

      {/* Row with Floating Left / Right Side Chevrons */}
      <div className="relative group/row w-full min-w-0">
        <div
          ref={scrollRef}
          className={`flex ${
            direction === "row"
              ? "flex-row overflow-x-auto gap-0.5 sm:gap-1 pl-2 sm:pl-3 md:pl-4 2xl:pl-5 pb-1 overscroll-x-contain"
              : "flex-col gap-1 px-3 sm:px-4 md:px-6 2xl:px-8"
          } scrollbar-hide`}
        >
          {children}
          {direction === "row" && (
            <span className="w-2 sm:w-3 md:w-4 2xl:w-5 shrink-0" aria-hidden="true" />
          )}
        </div>

        {/* Left Side Gradient + Floating Chevron */}
        {icons && direction === "row" && canScrollLeft && (
          <div className="hidden md:flex items-center justify-start absolute inset-y-0 left-0 w-16 bg-gradient-to-r from-[#121212] via-[#121212]/70 to-transparent pl-2 pointer-events-none opacity-0 group-hover/row:opacity-100 focus-within:opacity-100 transition-opacity duration-200 z-10">
            <button
              type="button"
              aria-label={`Scroll ${title || "section"} left`}
              onClick={() => scroll("left")}
              className="pointer-events-auto w-9 h-9 rounded-full bg-[#1f1f1f]/95 hover:bg-[#2e2e2e] border border-white/10 text-white shadow-[0_8px_20px_rgba(0,0,0,0.6)] flex items-center justify-center transition cursor-pointer btn-press"
            >
              <ChevronLeft size={18} />
            </button>
          </div>
        )}

        {/* Right Side Gradient + Floating Chevron */}
        {icons && direction === "row" && canScrollRight && (
          <div className="hidden md:flex items-center justify-end absolute inset-y-0 right-0 w-16 bg-gradient-to-l from-[#121212] via-[#121212]/70 to-transparent pr-2 pointer-events-none opacity-0 group-hover/row:opacity-100 focus-within:opacity-100 transition-opacity duration-200 z-10">
            <button
              type="button"
              aria-label={`Scroll ${title || "section"} right`}
              onClick={() => scroll("right")}
              className="pointer-events-auto w-9 h-9 rounded-full bg-[#1f1f1f]/95 hover:bg-[#2e2e2e] border border-white/10 text-white shadow-[0_8px_20px_rgba(0,0,0,0.6)] flex items-center justify-center transition cursor-pointer btn-press"
            >
              <ChevronRight size={18} />
            </button>
          </div>
        )}
      </div>

      <ConfirmModal
        open={showClearModal}
        title="Clear listening history?"
        description="This removes all items from your Recently Played shelf."
        confirmText="Clear history"
        cancelText="Cancel"
        onCancel={() => setShowClearModal(false)}
        onConfirm={handleClearAll}
      />
    </section>
  );
}

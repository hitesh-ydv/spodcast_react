import { useEffect, useState } from "react";
import { useSettings } from "@/context/SettingsContext";
import { DEFAULT_THEME } from "@/utils/extractColor";

export default function DetailBackdrop({ theme = DEFAULT_THEME, children }) {
  const { settings } = useSettings();
  const target = settings.ambientColors
    ? theme.backdropGradient || DEFAULT_THEME.backdropGradient
    : "linear-gradient(180deg, #121212 0%, #121212 100%)";

  const [layer, setLayer] = useState({
    previous: target,
    current: target,
    showCurrent: true,
    key: 0,
  });

  useEffect(() => {
    setLayer((prev) => {
      if (prev.current === target) return prev;
      return {
        previous: prev.current,
        current: target,
        showCurrent: false,
        key: prev.key + 1,
      };
    });
  }, [target]);

  useEffect(() => {
    if (layer.showCurrent) return;
    const raf = requestAnimationFrame(() => {
      setLayer((prev) => ({ ...prev, showCurrent: true }));
    });
    return () => cancelAnimationFrame(raf);
  }, [layer.key]);

  return (
    <div className="relative min-h-full pb-12 bg-[#121212] rounded-t-[8px] overflow-x-clip">
      {/* Continuous seamless color wash spanning Hero -> Action Bar -> Top Tracks */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[620px] rounded-t-[8px]"
        style={{ background: layer.previous }}
      />
      <div
        key={layer.key}
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[620px] rounded-t-[8px] transition-opacity duration-700 ease-out"
        style={{
          background: layer.current,
          opacity: layer.showCurrent ? 1 : 0,
        }}
      />

      <div className="relative z-10">{children}</div>
    </div>
  );
}

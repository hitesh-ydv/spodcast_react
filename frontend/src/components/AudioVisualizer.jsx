import { useEffect, useRef } from "react";
import { audioEngine } from "@/utils/audioEngine";

export default function AudioVisualizer({
  isPlaying = false,
  enabled = true,
  accentRgb = [167, 139, 250],
  onBeatScale,
  className = "",
}) {
  const canvasRef = useRef(null);
  const rafRef = useRef(null);
  const accentRef = useRef(accentRgb);
  const onBeatRef = useRef(onBeatScale);

  useEffect(() => {
    accentRef.current = accentRgb;
  }, [accentRgb]);

  useEffect(() => {
    onBeatRef.current = onBeatScale;
  }, [onBeatScale]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    ro?.observe(canvas);

    const clearFrame = () => {
      const rect = canvas.getBoundingClientRect();
      ctx.clearRect(0, 0, rect.width, rect.height);
      if (onBeatRef.current) onBeatRef.current(0);
    };

    if (!enabled || !isPlaying || prefersReduced) {
      clearFrame();
      return () => {
        ro?.disconnect();
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
      };
    }

    const analyser = audioEngine.getAnalyser();
    if (!analyser) {
      clearFrame();
      return () => ro?.disconnect();
    }

    const freqData = new Uint8Array(analyser.frequencyBinCount);
    const barCount = 32;
    const smoothBars = new Float32Array(barCount);

    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      ctx.clearRect(0, 0, w, h);

      analyser.getByteFrequencyData(freqData);

      // Compute low-frequency bass energy (bins 0..6) for subtle beat-reactive artwork halo
      let bassSum = 0;
      for (let i = 0; i < 6; i++) bassSum += freqData[i];
      const bassNorm = bassSum / (6 * 255);
      if (onBeatRef.current) onBeatRef.current(bassNorm);

      // Symmetrical center-weighted rounded bars
      const half = barCount / 2;
      const gap = w < 380 ? 3 : 4;
      const barWidth = Math.max(3, (w - gap * (barCount - 1)) / barCount);
      const totalWidth = barWidth * barCount + gap * (barCount - 1);
      const startX = (w - totalWidth) / 2;
      const [r, g, b] = accentRef.current || [167, 139, 250];

      for (let i = 0; i < barCount; i++) {
        // Mirror so bass sits toward the center and treble glides outward
        const distFromCenter = Math.abs(i - (half - 0.5)) / half;
        const binIdx = Math.min(
          freqData.length - 1,
          Math.floor(Math.pow(distFromCenter, 1.3) * (freqData.length * 0.65))
        );
        const target = freqData[binIdx] / 255;
        smoothBars[i] += (target - smoothBars[i]) * 0.3;

        const norm = smoothBars[i];
        const barH = Math.max(3, norm * (h * 0.92));
        const x = startX + i * (barWidth + gap);
        const y = (h - barH) / 2;

        const alpha = 0.28 + norm * 0.68;
        ctx.fillStyle = `rgba(${Math.min(255, r + 45)}, ${Math.min(
          255,
          g + 45
        )}, ${Math.min(255, b + 45)}, ${alpha.toFixed(3)})`;

        const radius = Math.min(barWidth / 2, barH / 2);
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barH, radius);
        ctx.fill();
      }

      rafRef.current = requestAnimationFrame(draw);
    };

    rafRef.current = requestAnimationFrame(draw);

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      ro?.disconnect();
      if (onBeatRef.current) onBeatRef.current(0);
    };
  }, [enabled, isPlaying]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none select-none ${className}`}
    />
  );
}

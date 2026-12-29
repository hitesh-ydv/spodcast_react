// Lightweight, cached dominant color extractor using Canvas
const colorCache = new Map();

const FALLBACK_COLOR = { r: 88, g: 56, b: 158 };

function clamp(v, min = 0, max = 255) {
  return Math.max(min, Math.min(max, Math.round(v)));
}

function rgbToHsl(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;

  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return { h: h / 6, s, l };
}

export function buildThemeFromRgb({ r, g, b }) {
  const cr = clamp(r);
  const cg = clamp(g);
  const cb = clamp(b);
  const lr = clamp(r + 18);
  const lg = clamp(g + 18);
  const lb = clamp(b + 18);
  const dr = clamp(r * 0.52);
  const dg = clamp(g * 0.52);
  const db = clamp(b * 0.52);

  return {
    rgb: [cr, cg, cb],
    heroGradient: `linear-gradient(180deg, rgba(${lr}, ${lg}, ${lb}, 0.85) 0%, rgba(${cr}, ${cg}, ${cb}, 0.45) 100%)`,
    pageGradient: `linear-gradient(180deg, rgba(${cr}, ${cg}, ${cb}, 0.28) 0px, rgba(18, 18, 18, 0.92) 232px, #121212 100%)`,
    backdropGradient: `linear-gradient(180deg, rgba(${lr}, ${lg}, ${lb}, 0.82) 0%, rgba(${cr}, ${cg}, ${cb}, 0.56) 240px, rgba(${cr}, ${cg}, ${cb}, 0.26) 400px, rgba(18, 18, 18, 0) 600px)`,
    contentScrim: `linear-gradient(180deg, rgba(18, 18, 18, 0.22) 0px, rgba(18, 18, 18, 0.72) 170px, #121212 310px)`,
    fullScreenGradient: `linear-gradient(180deg, rgb(${lr}, ${lg}, ${lb}) 0%, rgb(${cr}, ${cg}, ${cb}) 55%, rgb(${dr}, ${dg}, ${db}) 100%)`,
  };
}

export function extractDominantColor(imageUrl) {
  if (!imageUrl || typeof imageUrl !== "string") {
    return Promise.resolve(buildThemeFromRgb(FALLBACK_COLOR));
  }

  if (colorCache.has(imageUrl)) {
    return Promise.resolve(colorCache.get(imageUrl));
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";

    const finish = (rgb) => {
      const theme = buildThemeFromRgb(rgb);
      if (colorCache.size > 150) {
        const firstKey = colorCache.keys().next().value;
        colorCache.delete(firstKey);
      }
      colorCache.set(imageUrl, theme);
      resolve(theme);
    };

    const timeout = setTimeout(() => finish(FALLBACK_COLOR), 2500);

    img.onload = () => {
      clearTimeout(timeout);
      try {
        const canvas = document.createElement("canvas");
        const size = 24;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return finish(FALLBACK_COLOR);

        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        let bestScore = -1;
        let bestRgb = null;
        let avgR = 0;
        let avgG = 0;
        let avgB = 0;
        let count = 0;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];
          if (a < 180) continue;

          const { s, l } = rgbToHsl(r, g, b);
          if (l < 0.08 || l > 0.92) continue;

          avgR += r;
          avgG += g;
          avgB += b;
          count++;

          const lScore = 1 - Math.abs(l - 0.42) * 1.8;
          const score = s * 1.6 + Math.max(0, lScore);
          if (score > bestScore) {
            bestScore = score;
            bestRgb = { r, g, b };
          }
        }

        if (bestRgb) {
          finish({
            r: clamp(bestRgb.r * 0.8),
            g: clamp(bestRgb.g * 0.8),
            b: clamp(bestRgb.b * 0.8),
          });
        } else if (count > 0) {
          finish({
            r: clamp((avgR / count) * 0.72),
            g: clamp((avgG / count) * 0.72),
            b: clamp((avgB / count) * 0.72),
          });
        } else {
          finish(FALLBACK_COLOR);
        }
      } catch {
        finish(FALLBACK_COLOR);
      }
    };

    img.onerror = () => {
      clearTimeout(timeout);
      finish(FALLBACK_COLOR);
    };

    img.src = imageUrl;
  });
}

export const DEFAULT_THEME = buildThemeFromRgb(FALLBACK_COLOR);

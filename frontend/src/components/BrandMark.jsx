export default function BrandMark({ size = 32, showText = false }) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <span
        className="inline-flex items-center justify-center rounded-xl studio-gradient-btn shrink-0"
        style={{ width: size, height: size }}
      >
        <svg
          width={size * 0.58}
          height={size * 0.58}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <rect x="2" y="9" width="3" height="6" rx="1.5" fill="white" opacity="0.9" />
          <rect x="7" y="5" width="3" height="14" rx="1.5" fill="white" />
          <rect x="12" y="8" width="3" height="8" rx="1.5" fill="white" opacity="0.92" />
          <rect x="17" y="3" width="3" height="18" rx="1.5" fill="white" />
        </svg>
      </span>
      {showText && (
        <span className="text-base font-bold tracking-tight text-white">
          Spodcast
        </span>
      )}
    </span>
  );
}

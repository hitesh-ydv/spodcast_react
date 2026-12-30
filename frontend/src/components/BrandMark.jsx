import logoImg from "@/assets/spodcast-logo.jpg";

export default function BrandMark({ size = 32, showText = false }) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <span
        className="inline-flex items-center justify-center rounded-xl overflow-hidden shrink-0 ring-1 ring-white/15 shadow-[0_6px_20px_rgba(139,92,246,0.28)] bg-[#0c0b14]"
        style={{ width: size, height: size }}
      >
        <img
          src={logoImg}
          alt="Spodcast"
          draggable={false}
          className="w-full h-full object-cover"
        />
      </span>
      {showText && (
        <span className="text-[16px] font-bold tracking-tight text-white">
          Spodcast
        </span>
      )}
    </span>
  );
}

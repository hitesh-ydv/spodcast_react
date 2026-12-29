export default function Equalizer({ playing = true, className = "" }) {
  return (
    <span
      className={`inline-flex items-end gap-[2.5px] h-3.5 ${className}`}
      aria-hidden="true"
    >
      <span className={`eq-bar ${playing ? "" : "paused"}`} />
      <span className={`eq-bar ${playing ? "" : "paused"}`} />
      <span className={`eq-bar ${playing ? "" : "paused"}`} />
    </span>
  );
}

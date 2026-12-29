import { WifiOff, RefreshCw } from "lucide-react";
import BrandMark from "./BrandMark";

export default function MaintenanceModal({ isOpen, onRetry }) {
  if (!isOpen) return null;

  return (
    <div className="bg-[#181818] text-white w-full max-w-md rounded-xl shadow-2xl p-8 text-center border border-white/10 space-y-5">
      <div className="flex justify-center">
        <BrandMark size={48} />
      </div>

      <div className="space-y-2">
        <h1 className="text-xl font-bold flex items-center justify-center gap-2">
          <WifiOff size={18} className="text-violet-400" />
          Can't reach the server
        </h1>
        <p className="text-zinc-400 text-sm leading-relaxed">
          The API appears to be offline or undergoing maintenance. Please try again in a moment.
        </p>
      </div>

      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full studio-gradient-btn text-white text-sm font-semibold cursor-pointer"
        >
          <RefreshCw size={15} />
          Retry Connection
        </button>
      )}
    </div>
  );
}

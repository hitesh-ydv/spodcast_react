import toast, { Toaster, resolveValue } from "react-hot-toast";
import { Check, AlertCircle, Info } from "lucide-react";

export default function StudioToaster() {
  return (
    <Toaster
      position="bottom-center"
      gutter={8}
      containerClassName="studio-toaster-offset"
      containerStyle={{
        left: 16,
        right: 16,
        pointerEvents: "none",
      }}
      toastOptions={{
        duration: 2400,
      }}
    >
      {(t) => {
        const message = resolveValue(t.message, t);
        const isError = t.type === "error";
        const isSuccess = t.type === "success";
        const customIcon =
          typeof t.icon === "string" || (t.icon && typeof t.icon === "object")
            ? t.icon
            : null;

        return (
          <div
            onClick={() => toast.dismiss(t.id)}
            role="status"
            aria-live={isError ? "assertive" : "polite"}
            className={`pointer-events-auto cursor-pointer select-none flex items-center gap-2.5 max-w-[92vw] sm:max-w-sm px-4 py-2.5 rounded-lg text-[13px] font-semibold tracking-tight shadow-[0_14px_38px_rgba(0,0,0,0.65)] border backdrop-blur-xl ${
              isError
                ? "bg-[#241618]/95 border-red-500/30 text-red-100"
                : "bg-[#242424]/95 border-white/10 text-white"
            } ${t.visible ? "studio-toast-in" : "studio-toast-out"}`}
          >
            {customIcon ? (
              <span className="text-base leading-none shrink-0">{customIcon}</span>
            ) : isSuccess ? (
              <span className="w-5 h-5 rounded-full bg-violet-500 text-white flex items-center justify-center shrink-0">
                <Check size={12} strokeWidth={3} />
              </span>
            ) : isError ? (
              <span className="w-5 h-5 rounded-full bg-red-500/20 text-red-400 flex items-center justify-center shrink-0">
                <AlertCircle size={14} strokeWidth={2.4} />
              </span>
            ) : (
              <span className="w-5 h-5 rounded-full bg-white/10 text-violet-300 flex items-center justify-center shrink-0">
                <Info size={13} strokeWidth={2.4} />
              </span>
            )}

            <span className="truncate leading-snug">{message}</span>
          </div>
        );
      }}
    </Toaster>
  );
}

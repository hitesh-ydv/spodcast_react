import { useCallback, useEffect, useState } from "react";

let deferredInstallPrompt = null;
const listeners = new Set();

function notifyListeners() {
  listeners.forEach((fn) => fn());
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    notifyListeners();
  });

  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    notifyListeners();
  });
}

function checkStandalone() {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    window.navigator.standalone === true
  );
}

function checkIOS() {
  if (typeof navigator === "undefined") return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

export function usePWAInstall() {
  const [, forceUpdate] = useState(0);
  const [isInstalled, setIsInstalled] = useState(checkStandalone);
  const isIOS = checkIOS();

  useEffect(() => {
    const onChange = () => {
      setIsInstalled(checkStandalone());
      forceUpdate((n) => n + 1);
    };
    listeners.add(onChange);

    const mq = window.matchMedia?.("(display-mode: standalone)");
    mq?.addEventListener?.("change", onChange);

    return () => {
      listeners.delete(onChange);
      mq?.removeEventListener?.("change", onChange);
    };
  }, []);

  const promptInstall = useCallback(async () => {
    if (!deferredInstallPrompt) return "unavailable";
    deferredInstallPrompt.prompt();
    const { outcome } = await deferredInstallPrompt.userChoice;
    if (outcome === "accepted") {
      deferredInstallPrompt = null;
      setIsInstalled(true);
    }
    notifyListeners();
    return outcome;
  }, []);

  return {
    canInstall: !isInstalled && Boolean(deferredInstallPrompt),
    isInstalled,
    isIOS: !isInstalled && isIOS,
    promptInstall,
  };
}

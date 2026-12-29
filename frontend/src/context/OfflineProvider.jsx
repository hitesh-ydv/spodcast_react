import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

const OfflineContext = createContext();

export const OfflineProvider = ({ children }) => {
  const [showOfflineBanner, setShowOfflineBanner] = useState(
    typeof navigator !== "undefined" ? !navigator.onLine : false
  );
  const [isSlowNetwork, setIsSlowNetwork] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => {
    const handleOnline = () => setShowOfflineBanner(false);
    const handleOffline = () => setShowOfflineBanner(true);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const triggerSlowNetwork = useCallback((duration = 3500) => {
    setIsSlowNetwork(true);
    setShowOfflineBanner(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setIsSlowNetwork(false);
      if (navigator.onLine) {
        setShowOfflineBanner(false);
      }
    }, duration);
  }, []);

  return (
    <OfflineContext.Provider
      value={{ showOfflineBanner, isSlowNetwork, triggerSlowNetwork }}
    >
      {children}
    </OfflineContext.Provider>
  );
};

export const useOffline = () => useContext(OfflineContext);

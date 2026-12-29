import { useState, useEffect } from "react";
import fallbackImg from "@/assets/playlist_cover.jpg";

export default function SmartImage({
  src,
  alt = "",
  className = "",
  fallback = fallbackImg,
  eager = false,
  crossOrigin,
  onLoad,
}) {
  const [imgSrc, setImgSrc] = useState(src || fallback);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setImgSrc(src || fallback);
    setLoaded(false);
  }, [src, fallback]);

  return (
    <img
      src={imgSrc || fallback}
      alt={alt}
      loading={eager ? "eager" : "lazy"}
      decoding={eager ? "sync" : "async"}
      crossOrigin={crossOrigin}
      draggable={false}
      onDragStart={(e) => e.preventDefault()}
      onLoad={(e) => {
        setLoaded(true);
        if (onLoad) onLoad(e);
      }}
      onError={() => {
        if (imgSrc !== fallback) {
          setImgSrc(fallback);
        }
        setLoaded(true);
      }}
      className={`${className} transition-[opacity,transform] duration-300 ease-out ${
        loaded ? "opacity-100 scale-100" : "opacity-0 scale-[1.03]"
      }`}
    />
  );
}

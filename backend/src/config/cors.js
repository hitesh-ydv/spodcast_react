export const allowedOrigins = [
  "http://localhost:5173",
  "https://spodcastv2.vercel.app",
  "https://spodcast.me",
  "https://www.spodcast.me"
];

export function getCorsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin":
      allowedOrigins.includes(origin)
        ? origin
        : allowedOrigins[0],

    "Access-Control-Allow-Methods":
      "GET,POST,OPTIONS",

    "Access-Control-Allow-Headers":
      "Content-Type, Authorization"
  };
}
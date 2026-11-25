export type ImageSize = "w185" | "w300" | "w342" | "w500" | "w1280";

export function imageUrl(path: string | null, size: ImageSize): string | null {
  if (!path) return null;
  return `https://image.tmdb.org/t/p/${size}${path.startsWith("/") ? path : `/${path}`}`;
}

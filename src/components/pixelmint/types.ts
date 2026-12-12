export interface PixelMintUser {
  name: string;
  email: string;
}

export interface GalleryItem {
  id: string;
  prompt: string;
  imageDataUrl: string | null;
  caption: string | null;
  createdAt: number;
}

export interface GenerateSuccess {
  ok: true;
  imageDataUrl: string | null;
  caption: string | null;
  creditsUsed: number;
  remainingCredits: number;
}

export interface GenerateError {
  error?: string;
  message?: string;
  remainingCredits?: number;
  topupUrl?: string;
}

export const USER_STORAGE_KEY = "pixelmint:user";
export const GALLERY_STORAGE_KEY = "pixelmint:gallery";

/** Stable PixelMint user id derived from the email, e.g. `pm_alex_example_com`. */
export function userIdFromEmail(email: string): string {
  return "pm_" + email.trim().toLowerCase().replace(/[^a-z0-9]/g, "_");
}

export function readStoredUser(): PixelMintUser | null {
  try {
    const raw = window.localStorage.getItem(USER_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === "object" &&
      typeof (parsed as PixelMintUser).name === "string" &&
      typeof (parsed as PixelMintUser).email === "string" &&
      (parsed as PixelMintUser).email.includes("@")
    ) {
      return { name: (parsed as PixelMintUser).name, email: (parsed as PixelMintUser).email };
    }
  } catch {
    /* ignore */
  }
  return null;
}

export function readStoredGallery(): GalleryItem[] {
  try {
    const raw = window.sessionStorage.getItem(GALLERY_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (g): g is GalleryItem =>
        !!g &&
        typeof g === "object" &&
        typeof (g as GalleryItem).id === "string" &&
        typeof (g as GalleryItem).prompt === "string"
    );
  } catch {
    return [];
  }
}

/** Persist the newest items, dropping older ones until it fits the quota. */
export function writeStoredGallery(items: GalleryItem[]): void {
  let slice = items.slice(0, 6);
  while (slice.length > 0) {
    try {
      window.sessionStorage.setItem(GALLERY_STORAGE_KEY, JSON.stringify(slice));
      return;
    } catch {
      slice = slice.slice(0, slice.length - 1);
    }
  }
  try {
    window.sessionStorage.removeItem(GALLERY_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

export function downloadFilename(dataUrl: string, createdAt: number): string {
  const ext = dataUrl.startsWith("data:image/jpeg") ? "jpg" : "png";
  return `pixelmint-${createdAt}.${ext}`;
}

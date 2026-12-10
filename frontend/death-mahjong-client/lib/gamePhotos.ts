// Shared between the game end page and the photo route handlers.

export type GamePhoto = {
  playerId: string;
  url: string;
};

export const PHOTO_CONTENT_TYPE = "image/jpeg";

// Vercel Functions reject request bodies over 4.5 MB.
export const MAX_PHOTO_BYTES = 4 * 1024 * 1024;

const UPLOAD_WINDOW_MS = 24 * 60 * 60 * 1000;

const ID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

// Ids end up in blob pathnames, so only accept the GUIDs the backend creates.
export function isValidId(id: string) {
  return ID_PATTERN.test(id);
}

export function isPhotoUploadOpen(endedAt?: string | null) {
  if (!endedAt) return false;

  return Date.now() - new Date(endedAt).getTime() < UPLOAD_WINDOW_MS;
}

export function getPhotoPrefix(gameId: string) {
  return `game-photos/${gameId}/`;
}

export function getPhotoPathname(gameId: string, playerId: string) {
  return `${getPhotoPrefix(gameId)}${playerId}.jpg`;
}

// The version changes on every upload so a retaken photo replaces the old one.
export function getPhotoUrl(gameId: string, playerId: string, version: number) {
  return `/api/games/${gameId}/photos/${playerId}?v=${version}`;
}

export async function getGamePhotos(gameId: string): Promise<GamePhoto[]> {
  const response = await fetch(`/api/games/${gameId}/photos`);

  if (!response.ok) {
    throw new Error("Could not load photos");
  }

  return response.json();
}

export async function uploadGamePhoto(
  gameId: string,
  playerId: string,
  photo: Blob
): Promise<GamePhoto> {
  const response = await fetch(`/api/games/${gameId}/photos/${playerId}`, {
    method: "PUT",
    headers: {
      "Content-Type": PHOTO_CONTENT_TYPE,
    },
    body: photo,
  });

  if (!response.ok) {
    throw new Error((await response.text()) || "Could not upload photo");
  }

  return response.json();
}

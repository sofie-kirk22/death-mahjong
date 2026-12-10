import { list } from "@vercel/blob";
import {
  getPhotoPrefix,
  getPhotoUrl,
  isValidId,
  type GamePhoto,
} from "@/lib/gamePhotos";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ gameId: string }> }
) {
  const { gameId } = await params;

  if (!isValidId(gameId)) {
    return new Response("Invalid game id.", { status: 400 });
  }

  try {
    const prefix = getPhotoPrefix(gameId);
    const { blobs } = await list({ prefix });

    const photos: GamePhoto[] = blobs.map((blob) => {
      const playerId = blob.pathname.slice(prefix.length).replace(/\.jpg$/, "");

      return {
        playerId,
        url: getPhotoUrl(gameId, playerId, new Date(blob.uploadedAt).getTime()),
      };
    });

    return Response.json(photos, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("Could not list game photos", err);
    return new Response("Photo storage is unavailable.", { status: 503 });
  }
}

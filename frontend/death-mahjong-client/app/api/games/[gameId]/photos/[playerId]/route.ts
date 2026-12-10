import { get, put } from "@vercel/blob";
import {
  getPhotoPathname,
  getPhotoUrl,
  isPhotoUploadOpen,
  isValidId,
  MAX_PHOTO_BYTES,
  PHOTO_CONTENT_TYPE,
  type GamePhoto,
} from "@/lib/gamePhotos";

type Context = { params: Promise<{ gameId: string; playerId: string }> };

type CompletedGame = {
  endedAt: string;
  players: { playerId: string }[];
};

export async function GET(request: Request, { params }: Context) {
  const { gameId, playerId } = await params;

  if (!isValidId(gameId) || !isValidId(playerId)) {
    return new Response("Invalid id.", { status: 400 });
  }

  try {
    const result = await get(getPhotoPathname(gameId, playerId), {
      access: "private",
      // Skip the CDN copy so a retaken photo shows up right away.
      useCache: false,
      ifNoneMatch: request.headers.get("if-none-match") ?? undefined,
    });

    if (!result) {
      return new Response("Photo not found.", { status: 404 });
    }

    const headers = {
      "Cache-Control": "private, no-cache",
      ETag: result.blob.etag,
      "X-Content-Type-Options": "nosniff",
    };

    if (result.statusCode === 304) {
      return new Response(null, { status: 304, headers });
    }

    return new Response(result.stream, {
      headers: { ...headers, "Content-Type": PHOTO_CONTENT_TYPE },
    });
  } catch (err) {
    console.error("Could not read game photo", err);
    return new Response("Photo storage is unavailable.", { status: 503 });
  }
}

export async function PUT(request: Request, { params }: Context) {
  const { gameId, playerId } = await params;

  if (!isValidId(gameId) || !isValidId(playerId)) {
    return new Response("Invalid id.", { status: 400 });
  }

  if (Number(request.headers.get("content-length")) > MAX_PHOTO_BYTES) {
    return new Response("Photo is too large.", { status: 413 });
  }

  let game: CompletedGame;

  try {
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/stats/completed-games/${gameId}`,
      { cache: "no-store" }
    );

    if (response.status === 404) {
      return new Response("Completed game not found.", { status: 404 });
    }

    if (!response.ok) {
      throw new Error(`Backend responded with ${response.status}`);
    }

    game = await response.json();
  } catch (err) {
    console.error("Could not look up completed game", err);
    return new Response("Could not verify the game. Try again.", {
      status: 502,
    });
  }

  if (!game.players.some((player) => player.playerId === playerId)) {
    return new Response("Only players from this game can add a photo.", {
      status: 403,
    });
  }

  if (!isPhotoUploadOpen(game.endedAt)) {
    return new Response("Photos can only be added within 24 hours of the game.", {
      status: 403,
    });
  }

  const photo = new Uint8Array(await request.arrayBuffer());

  if (photo.byteLength > MAX_PHOTO_BYTES) {
    return new Response("Photo is too large.", { status: 413 });
  }

  const isJpeg = photo[0] === 0xff && photo[1] === 0xd8 && photo[2] === 0xff;

  if (!isJpeg) {
    return new Response("Photo must be a JPEG image.", { status: 415 });
  }

  try {
    // One photo per player: taking a new one replaces the previous one.
    await put(getPhotoPathname(gameId, playerId), photo.buffer, {
      access: "private",
      allowOverwrite: true,
      contentType: PHOTO_CONTENT_TYPE,
    });
  } catch (err) {
    console.error("Could not store game photo", err);
    return new Response("Could not save the photo. Try again.", {
      status: 503,
    });
  }

  const saved: GamePhoto = {
    playerId,
    url: getPhotoUrl(gameId, playerId, Date.now()),
  };

  return Response.json(saved);
}

import { PHOTO_CONTENT_TYPE } from "@/lib/gamePhotos";

const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.82;

// Redrawing the photo keeps uploads small and drops metadata such as GPS location.
async function drawToJpeg(
  source: CanvasImageSource,
  width: number,
  height: number
): Promise<Blob> {
  const scale = Math.min(1, MAX_DIMENSION / Math.max(width, height));

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);

  const context = canvas.getContext("2d");

  if (!context) {
    throw new Error("Canvas is not supported");
  }

  context.drawImage(source, 0, 0, canvas.width, canvas.height);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, PHOTO_CONTENT_TYPE, JPEG_QUALITY)
  );

  if (!blob) {
    throw new Error("Could not encode photo");
  }

  return blob;
}

export async function resizePhoto(file: File): Promise<Blob> {
  const sourceUrl = URL.createObjectURL(file);

  try {
    const image = new Image();
    image.src = sourceUrl;
    await image.decode();

    return await drawToJpeg(image, image.naturalWidth, image.naturalHeight);
  } finally {
    URL.revokeObjectURL(sourceUrl);
  }
}

export function captureVideoFrame(video: HTMLVideoElement): Promise<Blob> {
  return drawToJpeg(video, video.videoWidth, video.videoHeight);
}

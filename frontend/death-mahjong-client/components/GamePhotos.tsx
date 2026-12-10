"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { getPlayerIdForRoom } from "@/lib/gameSession";
import {
  getGamePhotos,
  isPhotoUploadOpen,
  uploadGamePhoto,
  type GamePhoto,
} from "@/lib/gamePhotos";
import { captureVideoFrame, resizePhoto } from "@/lib/resizePhoto";

type GamePhotosProps = {
  gameId: string;
  endedAt?: string | null;
  players: { playerId: string; playerName: string }[];
};

type Preview = {
  photo: Blob;
  url: string;
  fromWebcam: boolean;
};

const PRIMARY_BUTTON =
  "rounded-xl bg-red-700 px-5 py-3 font-semibold text-white shadow-sm transition hover:bg-red-800 disabled:opacity-60";
const SECONDARY_BUTTON =
  "rounded-xl border border-slate-300 bg-white px-5 py-3 font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800";

function getPromptSeenKey(gameId: string) {
  return `photoPromptSeen:${gameId}`;
}

// Phones and tablets have a better camera app than anything we can build here.
function hasNativeCameraApp() {
  return window.matchMedia("(pointer: coarse)").matches;
}

function getWebcamErrorMessage(err: unknown) {
  const name = err instanceof DOMException ? err.name : "";

  if (name === "NotAllowedError") {
    return "Camera access is blocked. Allow it in your browser, or choose an existing photo.";
  }

  if (name === "NotFoundError") {
    return "No camera found. Choose an existing photo instead.";
  }

  return "Could not start the camera. Choose an existing photo instead.";
}

export default function GamePhotos({ gameId, endedAt, players }: GamePhotosProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const libraryInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const [photos, setPhotos] = useState<GamePhoto[] | null>(null);
  const [uploaderId, setUploaderId] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [webcamStream, setWebcamStream] = useState<MediaStream | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadPhotos() {
      try {
        const loadedPhotos = await getGamePhotos(gameId);

        if (cancelled) return;

        setPhotos(loadedPhotos);

        if (isPhotoUploadOpen(endedAt)) {
          setUploaderId(getPlayerIdForRoom(gameId));
        }
      } catch (err) {
        // The results are still useful without photos, so leave the section out.
        console.warn("Could not load game photos", err);
      }
    }

    void loadPhotos();

    return () => {
      cancelled = true;
    };
  }, [gameId, endedAt]);

  const canAddPhoto = players.some((player) => player.playerId === uploaderId);
  const hasOwnPhoto = photos?.some((photo) => photo.playerId === uploaderId);

  // Ask once per game, as soon as we know this player has not added a photo.
  useEffect(() => {
    if (!canAddPhoto || hasOwnPhoto) return;
    if (localStorage.getItem(getPromptSeenKey(gameId))) return;

    dialogRef.current?.showModal();
  }, [canAddPhoto, hasOwnPhoto, gameId]);

  const previewUrl = preview?.url;

  useEffect(() => {
    if (!previewUrl) return;

    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  useEffect(() => {
    if (!webcamStream) return;

    if (videoRef.current) {
      videoRef.current.srcObject = webcamStream;
    }

    // Turns the camera off after capturing, closing, or leaving the page.
    return () => webcamStream.getTracks().forEach((track) => track.stop());
  }, [webcamStream]);

  function handleDialogClose() {
    localStorage.setItem(getPromptSeenKey(gameId), "true");
    setWebcamStream(null);
    setPreview(null);
    setError("");
  }

  async function startWebcam() {
    try {
      setIsBusy(true);
      setError("");

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
      });

      // The prompt may have been closed while the browser asked for permission.
      if (!dialogRef.current?.open) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      setWebcamStream(stream);
    } catch (err) {
      setError(getWebcamErrorMessage(err));
    } finally {
      setIsBusy(false);
    }
  }

  function handleTakePhoto() {
    if (hasNativeCameraApp()) {
      cameraInputRef.current?.click();
    } else {
      void startWebcam();
    }
  }

  async function handleWebcamCapture() {
    const video = videoRef.current;

    // No frame to capture until the video has started.
    if (!video?.videoWidth) return;

    try {
      setIsBusy(true);
      setError("");

      const photo = await captureVideoFrame(video);

      if (!dialogRef.current?.open) return;

      setPreview({ photo, url: URL.createObjectURL(photo), fromWebcam: true });
      setWebcamStream(null);
    } catch {
      setError("Could not take the photo. Try again.");
    } finally {
      setIsBusy(false);
    }
  }

  function handleTryAgain() {
    const reopenWebcam = preview?.fromWebcam;

    setPreview(null);

    if (reopenWebcam) {
      void startWebcam();
    }
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];

    // Clear the input so picking the same file again still triggers a change.
    event.target.value = "";

    if (!file) return;

    try {
      setIsBusy(true);
      setError("");

      const photo = await resizePhoto(file);
      setPreview({ photo, url: URL.createObjectURL(photo), fromWebcam: false });
    } catch {
      setError("Could not read that image. Try another one.");
    } finally {
      setIsBusy(false);
    }
  }

  async function handleUpload() {
    if (!preview || !uploaderId) return;

    try {
      setIsBusy(true);
      setError("");

      const saved = await uploadGamePhoto(gameId, uploaderId, preview.photo);

      setPhotos((current) => [
        ...(current ?? []).filter((photo) => photo.playerId !== saved.playerId),
        saved,
      ]);
      dialogRef.current?.close();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload photo");
    } finally {
      setIsBusy(false);
    }
  }

  if (!photos || (photos.length === 0 && !canAddPhoto)) return null;

  return (
    <>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">Photos</h2>

          {canAddPhoto && (
            <button
              type="button"
              onClick={() => dialogRef.current?.showModal()}
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium transition hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              {hasOwnPhoto ? "Retake your photo" : "Add your photo"}
            </button>
          )}
        </div>

        {photos.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            No photos yet. Be the first to add one.
          </p>
        ) : (
          <ul className="grid grid-cols-2 gap-4 md:grid-cols-3">
            {photos.map((photo) => {
              const playerName =
                players.find((player) => player.playerId === photo.playerId)
                  ?.playerName ?? "Player";

              return (
                <li key={photo.playerId}>
                  <a href={photo.url} target="_blank" rel="noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element -- private photo, must not go through the shared image cache */}
                    <img
                      src={photo.url}
                      alt={`Photo from ${playerName}`}
                      loading="lazy"
                      className="aspect-square w-full rounded-xl border border-slate-200 object-cover dark:border-slate-700"
                    />
                  </a>
                  <p className="mt-2 text-center text-sm font-semibold">
                    {playerName}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <dialog
        ref={dialogRef}
        onClose={handleDialogClose}
        aria-labelledby="photo-dialog-title"
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl bg-white p-6 text-center text-slate-950 shadow-2xl backdrop:bg-black/70 dark:bg-slate-950 dark:text-slate-100"
      >
        <h2 id="photo-dialog-title" className="text-2xl font-bold">
          {preview ? "Looking good?" : "Take a picture!"}
        </h2>

        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          {preview
            ? "Anyone who opens this game's results can see your photo."
            : "The game is over. Capture how everyone looks after all those sips."}
        </p>

        {preview && (
          // eslint-disable-next-line @next/next/no-img-element -- local preview
          <img
            src={preview.url}
            alt="Preview of your photo"
            className="mx-auto mt-4 max-h-[50vh] rounded-2xl"
          />
        )}

        {webcamStream && (
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            aria-label="Webcam preview"
            className="mx-auto mt-4 max-h-[50vh] w-full -scale-x-100 rounded-2xl bg-black"
          />
        )}

        {error && (
          <p
            role="alert"
            className="mt-4 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-200"
          >
            {error}
          </p>
        )}

        <div className="mt-5 flex flex-col gap-3">
          {preview ? (
            <>
              <button
                type="button"
                disabled={isBusy}
                onClick={handleUpload}
                className={PRIMARY_BUTTON}
              >
                {isBusy ? "Uploading..." : "Use this photo"}
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={handleTryAgain}
                className={SECONDARY_BUTTON}
              >
                Try again
              </button>
            </>
          ) : webcamStream ? (
            <>
              <button
                type="button"
                disabled={isBusy}
                onClick={handleWebcamCapture}
                className={PRIMARY_BUTTON}
              >
                Capture
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setWebcamStream(null)}
                className={SECONDARY_BUTTON}
              >
                Back
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={isBusy}
                onClick={handleTakePhoto}
                className={PRIMARY_BUTTON}
              >
                {isBusy ? "One moment..." : "Take photo"}
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => libraryInputRef.current?.click()}
                className={SECONDARY_BUTTON}
              >
                Choose existing photo
              </button>
            </>
          )}

          <button
            type="button"
            disabled={isBusy}
            onClick={() => dialogRef.current?.close()}
            className="px-5 py-2 text-sm text-slate-500 hover:underline disabled:opacity-60 dark:text-slate-400"
          >
            Not now
          </button>
        </div>

        {/* `capture` opens the camera app directly on phones. */}
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="user"
          aria-label="Take photo"
          onChange={handleFileChange}
          className="hidden"
        />
        <input
          ref={libraryInputRef}
          type="file"
          accept="image/*"
          aria-label="Choose existing photo"
          onChange={handleFileChange}
          className="hidden"
        />
      </dialog>
    </>
  );
}

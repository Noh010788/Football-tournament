"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import GalleryPhotoComments from "./GalleryPhotoComments";

type Photo = { id: string; caption: string | null; likeCount: number; commentCount: number; liked: boolean };
type Album = { id: string; title: string; photos: Photo[] };
type GalleryData = { albums: Album[]; photos: Photo[] };
type UploadMode = "single" | "new" | "existing";

const photoUrl = (id: string) => `/api/gallery/photos/${encodeURIComponent(id)}`;

function PhotoLikeButton({ photo, index, disabled, onClick }: {
  photo: Photo;
  index: number;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button className="gallery-like-button" type="button" aria-pressed={photo.liked} disabled={disabled}
      aria-label={`Like photo ${index + 1}, ${photo.likeCount} likes`}
      title={photo.liked ? "Remove like" : "Like photo"} onClick={onClick}>
      <span aria-hidden="true">👍︎</span> {photo.likeCount}
    </button>
  );
}

async function getGallery(signal?: AbortSignal): Promise<GalleryData> {
  const response = await fetch("/api/gallery", { cache: "no-store", signal });
  if (!response.ok) throw new Error("Could not load the gallery. Please try again.");
  return response.json();
}

export default function Gallery({ authenticated, onPhotosChanged }: { authenticated: boolean; onPhotosChanged: () => void }) {
  const [data, setData] = useState<GalleryData | null>(null);
  const [albumId, setAlbumId] = useState<string | null>(null);
  const [mode, setMode] = useState<UploadMode>("single");
  const [uploading, setUploading] = useState(false);
  const [deletingPhotoId, setDeletingPhotoId] = useState<string | null>(null);
  const [liking, setLiking] = useState(false);
  const [likeError, setLikeError] = useState<{ photoId: string; message: string } | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [retry, setRetry] = useState(0);
  const [viewer, setViewer] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const busy = uploading || liking || deletingPhotoId !== null;

  const activeAlbum = data?.albums.find((album) => album.id === albumId);
  const photos = activeAlbum?.photos ?? data?.photos ?? [];
  const activePhoto = viewer === null ? null : photos[viewer];

  const updatePhoto = useCallback((photoId: string, changes: Partial<Pick<Photo, "likeCount" | "commentCount" | "liked">>) => {
    const update = (photo: Photo) => photo.id === photoId ? { ...photo, ...changes } : photo;
    setData((current) => current && {
      photos: current.photos.map(update),
      albums: current.albums.map((album) => ({ ...album, photos: album.photos.map(update) }))
    });
  }, []);
  const updateCommentCount = useCallback((photoId: string, commentCount: number) => {
    updatePhoto(photoId, { commentCount });
  }, [updatePhoto]);

  useEffect(() => {
    const controller = new AbortController();
    void getGallery(controller.signal).then((gallery) => {
      if (!controller.signal.aborted) setData(gallery);
    }).catch((reason: unknown) => {
      if (!controller.signal.aborted) {
        setError(reason instanceof Error ? reason.message : "Could not load the gallery.");
      }
    });
    return () => controller.abort();
  }, [retry]);

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const body = new FormData(form);
    setUploading(true);
    setMessage("");
    setError("");
    try {
      const response = await fetch("/api/gallery", { method: "POST", body });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(result?.error ?? (response.status === 413
          ? "The server rejected this upload as too large. Try fewer or smaller photos."
          : "Could not upload the photos."));
      }
      form.reset();
      setMode("single");
      setMessage(result?.count === 1 ? "1 photo uploaded." : `${result?.count} photos uploaded.`);
      onPhotosChanged();
      setData(await getGallery());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not upload the photos.");
    } finally {
      setUploading(false);
    }
  }

  async function toggleLike(photo: Photo) {
    if (busy) return;
    setLiking(true);
    setLikeError(null);
    try {
      const response = await fetch(`${photoUrl(photo.id)}/like`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ liked: !photo.liked })
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error || "Could not save the like.");
      updatePhoto(photo.id, { liked: result.liked, likeCount: result.likeCount });
    } catch (reason) {
      setLikeError({ photoId: photo.id, message: reason instanceof Error ? reason.message : "Could not save the like." });
    } finally {
      setLiking(false);
    }
  }

  async function deletePhoto(photo: Photo) {
    if (!authenticated || busy || !window.confirm("Permanently delete this photo?")) return;
    setDeletingPhotoId(photo.id);
    setError("");
    setMessage("");
    try {
      const response = await fetch(photoUrl(photo.id), { method: "DELETE" });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error ?? "Could not delete the photo.");
      }
      setData((current) => current && {
        photos: current.photos.filter(({ id }) => id !== photo.id),
        albums: current.albums.map((album) => ({
          ...album, photos: album.photos.filter(({ id }) => id !== photo.id)
        }))
      });
      setMessage("Photo deleted.");
      onPhotosChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not delete the photo.");
    } finally {
      setDeletingPhotoId(null);
    }
  }

  function openPhoto(index: number) {
    setViewer(index);
    dialog.current?.showModal();
  }

  function movePhoto(direction: -1 | 1) {
    setViewer((index) => index === null ? null : Math.max(0, Math.min(photos.length - 1, index + direction)));
  }

  return (
    <section className="gallery-panel" aria-label="Tournament gallery">
      {authenticated && <details className="gallery-upload">
        <summary>Upload photos</summary>
        <form onSubmit={(event) => void upload(event)}>
          <fieldset disabled={busy}>
            <label>Upload type
              <select name="mode" value={mode} onChange={(event) => setMode(event.target.value as UploadMode)}>
                <option value="single">Single photo</option>
                <option value="new">New album</option>
                <option value="existing" disabled={!data?.albums.length}>Add to an existing album</option>
              </select>
            </label>
            {mode === "single" && <label>Caption (optional)<input name="caption" maxLength={160} /></label>}
            {mode === "new" && <label>Album title<input name="title" required maxLength={100} /></label>}
            {mode === "existing" && <label>Album
              <select name="albumId" defaultValue={activeAlbum?.id ?? ""} required>
                <option value="">Choose an album</option>
                {data?.albums.map((album) => <option key={album.id} value={album.id}>{album.title}</option>)}
              </select>
            </label>}
            <label>{mode === "single" ? "Photo" : "Photos"}
              <input key={mode} name="photos" type="file" accept="image/png,image/jpeg,image/webp"
                multiple={mode !== "single"} required aria-describedby="gallery-upload-limits" />
            </label>
            <p id="gallery-upload-limits">PNG, JPEG or WebP. Up to 5 MB each, 20 photos and 24 MB per upload.</p>
            <button type="submit" className="primary-button">{uploading ? "Uploading…" : mode === "new" ? "Create album" : "Upload"}</button>
          </fieldset>
        </form>
      </details>}
      {message && <p role="status">{message}</p>}
      {error && <div className="gallery-error" role="alert">
        {error}
        <button className="text-button" type="button" disabled={busy} onClick={() => { setError(""); setRetry((value) => value + 1); }}>Reload gallery</button>
      </div>}
      {!data && !error && <p role="status">Loading gallery…</p>}
      {data && !data.albums.length && !photos.length && <p>No tournament photos have been uploaded yet.</p>}

      {activeAlbum ? <div className="gallery-heading">
        <h3>{activeAlbum.title}</h3>
        <button className="text-button" type="button" onClick={() => setAlbumId(null)}>← Back to gallery</button>
      </div> : <>
        {!!data?.albums.length && <>
          <div className="gallery-heading"><h3>Albums</h3></div>
          <div className="gallery-grid">
            {data.albums.map((album) => <button className="gallery-tile" key={album.id} type="button" onClick={() => setAlbumId(album.id)}>
              {album.photos[0] && <img src={photoUrl(album.photos[0].id)} alt="" loading="lazy" />}
              <span><strong>{album.title}</strong><small>{album.photos.length} {album.photos.length === 1 ? "photo" : "photos"}</small></span>
            </button>)}
          </div>
        </>}
        {photos.length > 0 && <div className="gallery-heading"><h3>Photos</h3></div>}
      </>}

      {activeAlbum && !photos.length && <p>No photos in this album.</p>}
      {photos.length > 0 && <div className="gallery-grid">
        {photos.map((photo, index) => <div className="gallery-photo-card" key={photo.id}>
          <button className="gallery-tile" type="button" disabled={deletingPhotoId !== null}
            onClick={() => openPhoto(index)} aria-label={photo.caption ? `View ${photo.caption}` : `View photo ${index + 1}`}>
            <img src={photoUrl(photo.id)} alt={photo.caption ?? ""} loading="lazy" />
            {photo.caption && <span>{photo.caption}</span>}
          </button>
          <div className="gallery-photo-actions">
            <PhotoLikeButton photo={photo} index={index} disabled={busy} onClick={() => void toggleLike(photo)} />
            <button type="button" disabled={deletingPhotoId !== null}
              aria-label={`View comments for photo ${index + 1}, ${photo.commentCount} comments`}
              title="View comments" onClick={() => openPhoto(index)}>
              <span aria-hidden="true">💬︎</span> {photo.commentCount}
            </button>
            {authenticated && <button className="text-button gallery-photo-delete" type="button" disabled={busy}
              aria-label={`Delete photo ${index + 1}${photo.caption ? `: ${photo.caption}` : ""}`}
              onClick={() => void deletePhoto(photo)}>
              {deletingPhotoId === photo.id ? "Deleting…" : "Delete"}
            </button>}
          </div>
          {viewer === null && likeError?.photoId === photo.id && <p className="gallery-error" role="alert">{likeError.message}</p>}
        </div>)}
      </div>}

      <dialog ref={dialog} className="gallery-lightbox" aria-label="Tournament photo"
        onClose={() => setViewer(null)}
        onKeyDown={(event) => {
          if (event.target instanceof HTMLElement && event.target.closest("input, textarea")) return;
          if (event.key === "ArrowLeft") movePhoto(-1);
          if (event.key === "ArrowRight") movePhoto(1);
        }}>
        {activePhoto && viewer !== null && <>
          <div className="gallery-lightbox-bar">
            <div className="gallery-lightbox-counter">
              <span>{viewer + 1} / {photos.length}</span>
              <PhotoLikeButton photo={activePhoto} index={viewer} disabled={busy} onClick={() => void toggleLike(activePhoto)} />
            </div>
            <button type="button" autoFocus onClick={() => dialog.current?.close()}>Close</button>
          </div>
          {likeError?.photoId === activePhoto.id && <p className="gallery-comment-error" role="alert">{likeError.message}</p>}
          <div className="gallery-lightbox-content">
            <div className="gallery-lightbox-photo">
              <img src={photoUrl(activePhoto.id)} alt={activePhoto.caption ?? `Tournament photo ${viewer + 1}`} />
              {activePhoto.caption && <p>{activePhoto.caption}</p>}
              {photos.length > 1 && <div className="gallery-lightbox-bar">
                <button type="button" disabled={viewer === 0} onClick={() => movePhoto(-1)}>Previous</button>
                <button type="button" disabled={viewer === photos.length - 1} onClick={() => movePhoto(1)}>Next</button>
              </div>}
            </div>
            <GalleryPhotoComments key={activePhoto.id} photoId={activePhoto.id} onCommentCountChange={updateCommentCount} />
          </div>
        </>}
      </dialog>
    </section>
  );
}

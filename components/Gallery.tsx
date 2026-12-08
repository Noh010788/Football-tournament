"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

type Photo = { id: string; caption: string | null };
type Album = { id: string; title: string; photos: Photo[] };
type GalleryData = { albums: Album[]; photos: Photo[] };
type UploadMode = "single" | "new" | "existing";

const photoUrl = (id: string) => `/api/gallery/photos/${encodeURIComponent(id)}`;

async function getGallery(signal?: AbortSignal): Promise<GalleryData> {
  const response = await fetch("/api/gallery", { cache: "no-store", signal });
  if (!response.ok) throw new Error("Could not load the gallery. Please try again.");
  return response.json();
}

export default function Gallery({ authenticated }: { authenticated: boolean }) {
  const [data, setData] = useState<GalleryData | null>(null);
  const [albumId, setAlbumId] = useState<string | null>(null);
  const [mode, setMode] = useState<UploadMode>("single");
  const [uploading, setUploading] = useState(false);
  const [deletingPhotoId, setDeletingPhotoId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [retry, setRetry] = useState(0);
  const [viewer, setViewer] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const busy = uploading || deletingPhotoId !== null;

  const activeAlbum = data?.albums.find((album) => album.id === albumId);
  const photos = activeAlbum?.photos ?? data?.photos ?? [];
  const activePhoto = viewer === null ? null : photos[viewer];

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
      setData(await getGallery());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not upload the photos.");
    } finally {
      setUploading(false);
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
          {authenticated && <button className="text-button gallery-photo-delete" type="button" disabled={busy}
            aria-label={`Delete photo ${index + 1}${photo.caption ? `: ${photo.caption}` : ""}`}
            onClick={() => void deletePhoto(photo)}>
            {deletingPhotoId === photo.id ? "Deleting…" : "Delete"}
          </button>}
        </div>)}
      </div>}

      <dialog ref={dialog} className="gallery-lightbox" aria-label="Tournament photo"
        onClose={() => setViewer(null)}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") movePhoto(-1);
          if (event.key === "ArrowRight") movePhoto(1);
        }}>
        {activePhoto && viewer !== null && <>
          <div className="gallery-lightbox-bar">
            <span>{viewer + 1} / {photos.length}</span>
            <button type="button" autoFocus onClick={() => dialog.current?.close()}>Close</button>
          </div>
          <img src={photoUrl(activePhoto.id)} alt={activePhoto.caption ?? `Tournament photo ${viewer + 1}`} />
          {activePhoto.caption && <p>{activePhoto.caption}</p>}
          {photos.length > 1 && <div className="gallery-lightbox-bar">
            <button type="button" disabled={viewer === 0} onClick={() => movePhoto(-1)}>Previous</button>
            <button type="button" disabled={viewer === photos.length - 1} onClick={() => movePhoto(1)}>Next</button>
          </div>}
        </>}
      </dialog>
    </section>
  );
}

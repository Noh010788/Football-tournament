"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { FeaturedPhoto } from "@/lib/featured-gallery";

export default function HeroGallery({ initialPhotos, revision, onAvailabilityChange, children }: {
  initialPhotos: FeaturedPhoto[];
  revision: number;
  onAvailabilityChange: (available: boolean) => void;
  children: ReactNode;
}) {
  const [photos, setPhotos] = useState(initialPhotos);
  const [loadedIds, setLoadedIds] = useState<string[]>([]);
  const [activeId, setActiveId] = useState<string | undefined>(initialPhotos[0]?.id);
  const [outgoingId, setOutgoingId] = useState<string>();
  const [requestedId, setRequestedId] = useState<string>();
  const [playing, setPlaying] = useState(true);
  const frameRef = useRef<HTMLDivElement>(null);
  const activeIndex = photos.findIndex(({ id }) => id === activeId);
  const activePhoto = photos[activeIndex];
  const nextId = activePhoto && photos[(activeIndex + 1) % photos.length].id;
  const targetId = photos.find(({ id }) => id === requestedId)?.id ?? activePhoto?.id ?? photos[0]?.id;
  const hasPhotos = photos.length > 0;

  useEffect(() => {
    if (revision === 0 && initialPhotos.length) return;
    const controller = new AbortController();

    async function loadPhotos() {
      const response = await fetch("/api/gallery/featured", { cache: "no-store", signal: controller.signal });
      if (!response.ok) return;
      const { photos }: { photos: FeaturedPhoto[] } = await response.json();
      if (!controller.signal.aborted) setPhotos(photos);
    }

    void loadPhotos().catch(() => {});
    return () => controller.abort();
  }, [initialPhotos.length, revision]);

  useEffect(() => {
    onAvailabilityChange(hasPhotos);
  }, [hasPhotos, onAvailabilityChange]);

  useEffect(() => {
    setLoadedIds((current) => {
      const retained = current.filter((id) => id === activeId || id === outgoingId || id === targetId || id === nextId);
      return retained.length === current.length ? current : retained;
    });
  }, [activeId, outgoingId, targetId, nextId]);

  useEffect(() => {
    // A preloaded image can finish before React attaches its load handler.
    const images = Array.from(frameRef.current?.querySelectorAll<HTMLImageElement>("img[data-photo-id]") ?? []);
    const readyIds = images
      .filter((image) => image.complete && image.naturalWidth > 0)
      .map((image) => image.dataset.photoId ?? "");
    const failedIds = images
      .filter((image) => image.complete && image.naturalWidth === 0)
      .map((image) => image.dataset.photoId);
    if (readyIds.length) {
      setLoadedIds((ids) => readyIds.every((id) => ids.includes(id)) ? ids : [...new Set([...ids, ...readyIds])]);
    }
    if (failedIds.length) setPhotos((current) => current.filter(({ id }) => !failedIds.includes(id)));
  }, [activeId, outgoingId, targetId, nextId]);

  useEffect(() => {
    if (!targetId || targetId === activeId || !loadedIds.includes(targetId)) return;
    setOutgoingId(activeId);
    setActiveId(targetId);
  }, [activeId, loadedIds, targetId]);

  useEffect(() => {
    if (!playing || !activeId || targetId !== activeId || !nextId || nextId === activeId) return;
    const timer = window.setTimeout(() => setRequestedId(nextId), 5000);
    return () => window.clearTimeout(timer);
  }, [activeId, nextId, playing, targetId]);

  function move(direction: -1 | 1) {
    const index = (activeIndex + direction + photos.length) % photos.length;
    setRequestedId(photos[index].id);
  }

  if (!photos.length) return children;

  return <div className="hero-gallery" role="region" aria-label="Gallery slideshow">
    <div className="hero-gallery-frame" ref={frameRef}>
      {photos.filter(({ id }) => id === activeId || id === outgoingId || id === targetId || id === nextId).map((photo) =>
        <img
          key={photo.id}
          data-photo-id={photo.id}
          className={photo.id === activeId ? "is-active" : photo.id === outgoingId ? "is-outgoing" : undefined}
          src={`/api/gallery/photos/${encodeURIComponent(photo.id)}`}
          alt={photo.caption || "Tournament gallery photo"}
          aria-hidden={photo.id !== activeId}
          decoding="async"
          onLoad={() => setLoadedIds((ids) => ids.includes(photo.id) ? ids : [...ids, photo.id])}
          onError={() => setPhotos((current) => current.filter(({ id }) => id !== photo.id))}
        />
      )}
    </div>
    {photos.length > 1 && <div className="hero-gallery-controls">
      <button type="button" onClick={() => move(-1)} disabled={!activePhoto} aria-label="Previous photo">
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m12 5-5 5 5 5" /></svg>
      </button>
      <button type="button" onClick={() => move(1)} disabled={!activePhoto} aria-label="Next photo">
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m8 5 5 5-5 5" /></svg>
      </button>
      <button type="button" onClick={() => setPlaying(!playing)} aria-label={playing ? "Pause slideshow" : "Play slideshow"}>
        <svg viewBox="0 0 20 20" aria-hidden="true">
          {playing ? <path d="M7 5v10m6-10v10" /> : <path d="m7 5 7 5-7 5z" />}
        </svg>
      </button>
    </div>}
  </div>;
}

"use client";

import { useEffect, useState, type FormEvent } from "react";

type Comment = { id: string; authorName: string; message: string };

export default function GalleryPhotoComments({ photoId, onCommentCountChange }: {
  photoId: string;
  onCommentCountChange: (photoId: string, count: number) => void;
}) {
  const url = `/api/gallery/photos/${encodeURIComponent(photoId)}/comments`;
  const [comments, setComments] = useState<Comment[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    async function loadComments() {
      try {
        const response = await fetch(url, { signal: request.signal, cache: "no-store" });
        if (!response.ok) throw new Error("Could not load comments.");
        const result: { comments: Comment[] } = await response.json();
        if (!request.signal.aborted) {
          setComments(result.comments);
          onCommentCountChange(photoId, result.comments.length);
        }
      } catch {
        if (!request.signal.aborted) setError("Could not load comments.");
      } finally {
        if (!request.signal.aborted) setLoading(false);
      }
    }
    void loadComments();
    return () => request.abort();
  }, [url, retry, photoId, onCommentCountChange]);

  async function postComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading || submitting || !comments) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ staffCode: data.get("staffCode"), message: data.get("message") })
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error ?? "Could not post the comment.");
      const comment: Comment = result.comment;
      const updated = [...comments, comment];
      setComments(updated);
      onCommentCountChange(photoId, updated.length);
      form.reset();
      const composer = form.closest("details");
      if (composer?.open) {
        composer.open = false;
        composer.querySelector("summary")?.focus();
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not post the comment.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="gallery-comments" aria-labelledby="gallery-comments-title">
      <h3 id="gallery-comments-title">Comments</h3>
      {loading && <p role="status">Loading comments…</p>}
      {comments?.length === 0 && <p>No comments yet.</p>}
      {!!comments?.length && (
        <ul className="gallery-comment-list" aria-live="polite">
          {comments.map((comment) => (
            <li key={comment.id}>
              <p className="gallery-comment-message">{comment.message}</p>
              <span className="gallery-comment-author">{comment.authorName}</span>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="gallery-comment-error" role="alert">{error}</p>}
      {!loading && comments === null ? (
        <button type="button" onClick={() => { setError(""); setLoading(true); setRetry((value) => value + 1); }}>Reload comments</button>
      ) : (
        <details className="gallery-comment-composer">
          <summary>Comment</summary>
          <form className="gallery-comment-form" onSubmit={(event) => void postComment(event)}>
            <label>Staff code<input name="staffCode" required maxLength={64} autoComplete="off" disabled={loading || submitting} /></label>
            <label>Comment<textarea name="message" required maxLength={500} rows={3} disabled={loading || submitting} /></label>
            <button type="submit" disabled={loading || submitting}>{submitting ? "Posting…" : "Post comment"}</button>
          </form>
        </details>
      )}
    </section>
  );
}

"use client";

import { FormEvent, useEffect, useId, useRef, useState } from "react";
import { teamLogoAccept } from "@/lib/team-logo";
import { isExternalRosterTeam } from "@/lib/roster-policy";

type StaffDetails = {
  name: string | null;
  company: string | null;
  department: string | null;
  nation: string | null;
};
type Player = { id: string; name: string; shirtNumber: number | null; position?: string | null; staff?: StaffDetails | null };
type RosterDetails = { players: (Player & { staffCode: string | null })[] };

export default function TeamRoster({ team, authenticated, publicUploadEnabled, onClose, onSignIn, onUpdate }: {
  team: { id: string; name: string; logo?: { updatedAt: string } | null; players: Player[] };
  authenticated: boolean;
  publicUploadEnabled: boolean;
  onClose: () => void;
  onSignIn: () => void;
  onUpdate: () => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const editFormId = useId();
  const externalRoster = isExternalRosterTeam(team.name);
  const [details, setDetails] = useState<RosterDetails | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [logoFeedback, setLogoFeedback] = useState<{ text: string; error?: boolean } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Player | null>(null);
  const [editingPlayerId, setEditingPlayerId] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const modal = dialog.current;
    modal?.showModal();
    return () => modal?.close();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/admin/roster?teamId=${encodeURIComponent(team.id)}`, {
      cache: "no-store", signal: controller.signal
    }).then(async (response) => {
      if (!response.ok) throw new Error("Could not load the team's roster. Please try again.");
      const result: RosterDetails = await response.json();
      if (!controller.signal.aborted) setDetails(result);
    }).catch((reason: unknown) => {
      if (!controller.signal.aborted && reason instanceof Error) setError(reason.message);
    });
    return () => controller.abort();
  }, [team.id, refresh]);

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = new FormData(form);
    body.set("teamId", team.id);
    await saveRoster(form, { body });
  }

  async function addPlayer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    await saveRoster(form, {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ staffCode: "", ...values, teamId: team.id })
    });
  }

  async function uploadLogo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const body = new FormData(form);
    setBusy(true);
    setLogoFeedback(null);
    try {
      const response = await fetch(`/api/teams/${encodeURIComponent(team.id)}/logo`, { method: "PUT", body });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error ?? "Could not save the logo.");
      form.reset();
      setLogoFeedback({ text: "Team logo saved." });
      await onUpdate();
    } catch (reason) {
      setLogoFeedback({ text: reason instanceof Error ? reason.message : "Could not save the logo.", error: true });
    } finally {
      setBusy(false);
    }
  }

  async function saveRoster(form: HTMLFormElement, options: RequestInit) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const response = await fetch("/api/admin/roster", { ...options, method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Upload failed.");
      form.reset();
      setMessage(`Saved ${result.count} players for ${team.name}.`);
      setRefresh((value) => value + 1);
      await onUpdate();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }

  async function editShirt(event: FormEvent<HTMLFormElement>, playerId: string) {
    event.preventDefault();
    if (!authenticated || busy || editingPlayerId !== playerId) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/roster", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teamId: team.id, playerId, shirtName: form.get("shirtName"), number: form.get("number")
        })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not save the shirt details.");
      const { name, shirtNumber } = result.player as Pick<Player, "name" | "shirtNumber">;
      setDetails((current) => current && {
        ...current,
        players: current.players.map((player) => player.id === playerId ? { ...player, name, shirtNumber } : player)
      });
      setEditingPlayerId(null);
      setMessage("Shirt details saved.");
      setRefresh((value) => value + 1);
      await onUpdate();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save the shirt details.");
    } finally {
      setBusy(false);
    }
  }

  async function deletePlayer(player: Player) {
    if (!authenticated || busy || pendingDelete?.id !== player.id) return;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const query = new URLSearchParams({ teamId: team.id, playerId: player.id });
      const response = await fetch(`/api/admin/roster?${query}`, { method: "DELETE" });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error || "Could not delete the player.");
      }
      setDetails((current) => current && {
        ...current,
        players: current.players.filter(({ id }) => id !== player.id)
      });
      setPendingDelete(null);
      setMessage(`Removed ${player.name} from ${team.name}.`);
      setRefresh((value) => value + 1);
      await onUpdate();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not delete the player.");
    } finally {
      setBusy(false);
    }
  }

  const players = details?.players ?? team.players;
  const playerPositions = new Map(team.players.map(({ id, position }) => [id, position]));
  const canUploadLogo = authenticated || (publicUploadEnabled && !team.logo);
  return (
    <dialog
      ref={dialog}
      className="team-roster-dialog"
      aria-labelledby="team-roster-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className="roster-heading">
        <div>
          <p className="section-kicker">Team roster</p>
          <h2 id="team-roster-title">{team.name}</h2>
        </div>
        <button type="button" onClick={onClose} disabled={busy}>Close</button>
      </div>
      {(canUploadLogo || team.logo || logoFeedback) && (
        <section className="roster-logo-panel" aria-labelledby="roster-logo-title">
          {team.logo && <img className="team-card-logo"
            src={`/api/teams/${encodeURIComponent(team.id)}/logo?v=${encodeURIComponent(team.logo.updatedAt)}`}
            alt={`${team.name} logo`} />}
          <div>
            <h3 id="roster-logo-title">Team logo</h3>
            {canUploadLogo && (
              <form onSubmit={(event) => void uploadLogo(event)}>
                <div className="roster-logo-controls">
                  <input name="logo" type="file" accept={teamLogoAccept} aria-label="Choose team logo" required disabled={busy} />
                  <button type="submit" disabled={busy}>Save logo</button>
                </div>
                <p>PNG, JPEG or WebP, up to 1 MB.</p>
              </form>
            )}
            {logoFeedback && <p role={logoFeedback.error ? "alert" : "status"}
              className={logoFeedback.error ? "roster-error" : undefined}>{logoFeedback.text}</p>}
          </div>
        </section>
      )}
      <div className="roster-table-scroll" role="region" aria-label="Team players" tabIndex={0}>
      <table className="roster-table roster-table-full">
        <thead><tr>
          <th scope="col">Staff code</th>
          <th scope="col">Name</th>
          <th scope="col">Company</th>
          <th scope="col">Department</th>
          <th scope="col">Nation</th>
          <th scope="col">Shirt name <small className="roster-column-translation">ຊື່ດ້ານຫຼັງເສື້ອ</small></th>
          <th scope="col" className="roster-shirt-number">Number <small className="roster-column-translation">ເບີເສື້ອ</small></th>
          {authenticated && <th scope="col" className="roster-actions-heading">Actions</th>}
        </tr></thead>
        <tbody>
          {players.map((player) => {
            const editing = authenticated && player.id === editingPlayerId;
            const position = playerPositions.get(player.id);
            return <tr key={player.id}>
              <td>{"staffCode" in player && typeof player.staffCode === "string" ? player.staffCode : "—"}</td>
              <td>{player.staff?.name ?? "—"}</td>
              <td>{player.staff?.company ?? "—"}</td>
              <td>{player.staff?.department ?? "—"}</td>
              <td>{player.staff?.nation ?? "—"}</td>
              <td>{editing ? (
                <input form={editFormId} name="shirtName" aria-label="Name of Shirts" defaultValue={player.name}
                  required maxLength={60} size={12} autoComplete="off" disabled={busy} />
              ) : <>{player.name}{position && <small className="roster-player-position">{position}</small>}</>}</td>
              <td className="roster-shirt-number">{editing ? (
                <input form={editFormId} name="number" aria-label="Shirt number" defaultValue={player.shirtNumber ?? ""}
                  required inputMode="numeric" pattern="[0-9]{1,2}" maxLength={2} size={3} autoComplete="off" disabled={busy} />
              ) : player.shirtNumber ?? "—"}</td>
              {authenticated && <td>
                {editing ? (
                  <form className="roster-row-actions" id={editFormId} onSubmit={(event) => void editShirt(event, player.id)}>
                    <button type="submit" disabled={busy}>Save</button>
                    <button type="button" disabled={busy} onClick={() => { setEditingPlayerId(null); setError(""); }}>Cancel</button>
                  </form>
                ) : <div className="roster-row-actions">
                  <button type="button" disabled={busy || editingPlayerId !== null} aria-label={`Edit shirt details for ${player.name}`}
                    onClick={() => { setEditingPlayerId(player.id); setPendingDelete(null); setError(""); setMessage(""); }}>Edit</button>
                  <button className="roster-delete" type="button" disabled={busy || editingPlayerId !== null} aria-label={`Delete ${player.name}`}
                    onClick={() => { setPendingDelete(player); setError(""); setMessage(""); }}>Delete</button>
                </div>}
              </td>}
            </tr>;
          })}
          {players.length === 0 && <tr><td colSpan={authenticated ? 8 : 7}>No players listed.</td></tr>}
        </tbody>
      </table>
      </div>
      {editingPlayerId && error && <p className="roster-error" role="alert">{error}</p>}
      {authenticated && pendingDelete && (
        <div className="roster-confirm">
          <p>Remove <strong>{pendingDelete.name}</strong> from {team.name}?</p>
          <button className="roster-delete" type="button" disabled={busy}
            onClick={() => void deletePlayer(pendingDelete)}>Confirm delete</button>
          <button type="button" disabled={busy} onClick={() => setPendingDelete(null)}>Cancel</button>
        </div>
      )}
      {authenticated || publicUploadEnabled ? (
        <div className="roster-imports">
          <form onSubmit={(event) => void upload(event)}>
            <h3>Upload players for {team.name}</h3>
            {externalRoster ? (
              <p>Enter a shirt name and number for each IB player. Staff code, Name and Nation are optional.
                {" Company and Department are both set to IB automatically."}
                {authenticated ? " Importing an existing number updates the player's shirt name and any additional details provided." : " Ask an organizer to change an existing entry."}
              </p>
            ) : (
              <p>Each row needs a Staff code, a shirt name and a number. {authenticated
                ? "Uploading the same code again updates that player's shirt details."
                : "Use this form for new players. Ask an organizer to change an existing entry."}</p>
            )}
            <a download={externalRoster ? "ib-roster-template.csv" : "team-roster-template.csv"}
              href={`data:text/csv;charset=utf-8,${encodeURIComponent(externalRoster ? "Staff code,Name,Nation,Name of Shirts,Number\r\n" : "Staff code,Name of Shirts,Number\r\n")}`}>
              Download CSV template
            </a>
            <label>Team workbook<input name="file" type="file" accept=".xls,.xlsx,.csv" required disabled={busy} /></label>
            <button type="submit" disabled={busy}>Import players</button>
          </form>
          <details className="roster-add-player" open={!authenticated || undefined}>
            <summary>Add a player manually</summary>
            <form onSubmit={(event) => void addPlayer(event)}>
              <div className="roster-manual-fields">
                <label>Staff code{externalRoster ? " (optional)" : ""}
                  <input name="staffCode" required={!externalRoster} maxLength={64} autoComplete="off" disabled={busy} />
                </label>
                {externalRoster && <>
                  <label>Name (optional)
                    <input name="staffName" maxLength={120} autoComplete="off" disabled={busy} />
                  </label>
                  <label>Nation (optional)
                    <input name="nation" maxLength={80} autoComplete="off" disabled={busy} />
                  </label>
                </>}
                <label>Name of Shirts (ຊື່ດ້ານຫຼັງເສື້ອ)
                  <input name="shirtName" required maxLength={60} autoComplete="off" disabled={busy} />
                </label>
                <label>Number (ເບີເສື້ອ)
                  <input name="number" type="number" min="0" max="99" required disabled={busy} />
                </label>
              </div>
              <button type="submit" disabled={busy}>Save player</button>
            </form>
          </details>
        </div>
      ) : <div className="roster-upload-closed">
        <p>Public player uploads are closed.</p>
        <button type="button" onClick={onSignIn}>Admin sign in to manage players</button>
      </div>}
      {busy && <p role="status">Saving changes…</p>}
      {message && <p role="status">{message}</p>}
      {!editingPlayerId && error && <p className="roster-error" role="alert">{error}</p>}
    </dialog>
  );
}

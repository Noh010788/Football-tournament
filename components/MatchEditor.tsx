import { useState, type FormEvent } from "react";
import type { GoalSide } from "@/lib/match-goals";
import { restrictedTeamMessage } from "@/lib/penalty-playoffs";
import type { Match } from "./TournamentApp";

type Option = { id: string; name: string };
type TeamOption = Option & { players: (Option & { shirtNumber: number | null })[] };
type ScorerDraft = { side: GoalSide; playerId: string; goals: string };

export default function MatchEditor({ match, dateLabel, teams, eligibleTeams, venues, busy, saving, onSubmit }: {
  match: Match;
  dateLabel: string;
  teams: TeamOption[];
  eligibleTeams: ReadonlyMap<string, string> | null;
  venues: Option[];
  busy: boolean;
  saving: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const [homeTeamId, setHomeTeamId] = useState(match.homeTeam?.id ?? "");
  const [awayTeamId, setAwayTeamId] = useState(match.awayTeam?.id ?? "");
  const playoff = match.stage === "PENALTY_PLAYOFF";
  const teamChoices = eligibleTeams ? teams.filter(({ id }) => eligibleTeams.has(id)) : teams;
  const teamOptions = (selectedId: string, opposingId: string) => (
    <>
      <option value="">TBD</option>
      {eligibleTeams && selectedId && !eligibleTeams.has(selectedId) && (
        <option value={selectedId} disabled>{teams.find(({ id }) => id === selectedId)?.name ?? "Previously selected team"}</option>
      )}
      {teamChoices.map(({ id, name }) => {
        const qualification = eligibleTeams?.get(id);
        return <option key={id} value={id} disabled={!!eligibleTeams && id === opposingId && id !== selectedId}>
          {qualification ? `${qualification} · ${name}` : name}
        </option>;
      })}
    </>
  );
  const [scorers, setScorers] = useState<ScorerDraft[]>(() =>
    (match.goalScorers ?? []).map(({ side, playerId, goals }) => ({ side, playerId, goals: String(goals) }))
  );
  const goalEntries = JSON.stringify(scorers.map(({ side, playerId, goals }) => ({ side, playerId, goals: Number(goals) })));
  const savedEntries = JSON.stringify((match.goalScorers ?? []).map(({ side, playerId, goals }) => ({ side, playerId, goals })));

  function editScorer(index: number, change: Partial<ScorerDraft>) {
    setScorers((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, ...change } : row));
  }

  return (
    <form className="admin-match-card" onSubmit={onSubmit}>
      <header>
        <h4>{match.homeTeam?.name ?? "TBD"} <span>vs</span> {match.awayTeam?.name ?? "TBD"}</h4>
        <p>{dateLabel} · {match.kickoffTime} · {match.venue?.name ?? "Venue TBC"}</p>
      </header>
      <fieldset disabled={busy}>
        <div className="admin-match-fields">
          <label>Match date<input name="matchDay" type="date" defaultValue={match.matchDay} required /></label>
          <label>Kick-off<input name="kickoffTime" type="time" defaultValue={match.kickoffTime} required /></label>
          <label>End time<input name="endTime" type="time" defaultValue={match.endTime ?? ""} /></label>
          <label>Venue
            <select name="venueId" defaultValue={match.venue?.id ?? ""}>
              <option value="">TBC</option>
              {venues.map((venue) => <option key={venue.id} value={venue.id}>{venue.name}</option>)}
            </select>
          </label>
        </div>
        <div className="admin-match-fields">
          <label>Home score<input name="homeScore" type="number" min="0" max="99" placeholder="–" defaultValue={match.homeScore ?? ""} /></label>
          <label>Away score<input name="awayScore" type="number" min="0" max="99" placeholder="–" defaultValue={match.awayScore ?? ""} /></label>
          <label>Status
            <select name="status" defaultValue={match.status}>
              <option value="SCHEDULED">Scheduled</option>
              <option value="LIVE">Live</option>
              <option value="COMPLETED">Completed</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </label>
          <button type="submit" className="save-button">{saving ? "Saving…" : "Save match"}</button>
        </div>
        {goalEntries !== savedEntries && <input name="goalScorers" type="hidden" value={goalEntries} />}
        <details className="admin-match-extra">
          <summary>Goal scorers{scorers.length ? ` (${scorers.length})` : ""}</summary>
          <div className="goal-scorer-grid">
            {(["home", "away"] as const).map((side) => {
              const team = teams.find(({ id }) => id === (side === "home" ? homeTeamId : awayTeamId));
              const players = team?.players ?? [];
              const rows = scorers.map((row, index) => ({ row, index })).filter(({ row }) => row.side === side);
              const selected = new Set(rows.map(({ row }) => row.playerId));
              const canAdd = players.some(({ id }) => !selected.has(id)) && !selected.has("");
              const teamLabel = team?.name ?? (side === "home" ? "Home team" : "Away team");
              return <section key={side} aria-label={`${teamLabel} goal scorers`}>
                <h5>{teamLabel}</h5>
                {rows.map(({ row, index }) => {
                  const savedName = match.goalScorers?.find((scorer) => scorer.side === side && scorer.playerId === row.playerId)?.name;
                  const missing = row.playerId && !players.some(({ id }) => id === row.playerId);
                  return <div className="goal-scorer-row" key={index}>
                    <label>Player<select required value={row.playerId} onChange={(event) => editScorer(index, { playerId: event.target.value })}>
                      <option value="">Choose player</option>
                      {missing && <option value={row.playerId}>{savedName ?? "Previously selected player"}</option>}
                      {players.filter(({ id }) => id === row.playerId || !selected.has(id)).map((player) => (
                        <option key={player.id} value={player.id}>
                          {player.shirtNumber == null ? "" : `#${player.shirtNumber} `}{player.name}
                        </option>
                      ))}
                    </select></label>
                    <label>Goals<input type="number" min="1" max="99" required value={row.goals}
                      onChange={(event) => editScorer(index, { goals: event.target.value })} /></label>
                    <button type="button" onClick={() => setScorers((entries) => entries.filter((_, entryIndex) => entryIndex !== index))}>Remove</button>
                  </div>;
                })}
                {!players.length && <p>No players listed for this team.</p>}
                <button className="goal-add-button" type="button" disabled={!canAdd}
                  onClick={() => setScorers((entries) => [...entries, { side, playerId: "", goals: "1" }])}>
                  Add scorer
                </button>
              </section>;
            })}
          </div>
        </details>
        <details className="admin-match-extra" open={!!eligibleTeams || undefined}>
          <summary>{playoff ? "Penalty play-off teams and scores" : "Teams and penalty scores"}</summary>
          {eligibleTeams && <p>{restrictedTeamMessage(match.stage)}</p>}
          <div className="admin-match-fields">
            <label>Home team
              <select name="homeTeamId" value={homeTeamId} onChange={(event) => setHomeTeamId(event.target.value)}>
                {teamOptions(homeTeamId, awayTeamId)}
              </select>
            </label>
            <label>Away team
              <select name="awayTeamId" value={awayTeamId} onChange={(event) => setAwayTeamId(event.target.value)}>
                {teamOptions(awayTeamId, homeTeamId)}
              </select>
            </label>
            <label>Home penalties<input name="homePenalties" type="number" min="0" max="99" defaultValue={match.homePenalties ?? ""} /></label>
            <label>Away penalties<input name="awayPenalties" type="number" min="0" max="99" defaultValue={match.awayPenalties ?? ""} /></label>
          </div>
        </details>
      </fieldset>
    </form>
  );
}

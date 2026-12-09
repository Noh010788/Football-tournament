"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import TeamRoster from "./TeamRoster";
import MatchEditor from "./MatchEditor";
import Gallery from "./Gallery";
import HeroGallery from "./HeroGallery";
import type { FeaturedPhoto } from "@/lib/featured-gallery";
import { teamLogoAccept } from "@/lib/team-logo";
import type { GoalScorer } from "@/lib/match-goals";
import { getAvailableTeams, getPenaltyPlayoffStandings, hasRestrictedTeams } from "@/lib/penalty-playoffs";

type Team = { id: string; name: string; department: string | null; logo?: { updatedAt: string } | null; group: { code: string } | null; players: { id: string; name: string; shirtNumber: number | null; position: string | null }[]; _count?: { players: number } };
export type Match = {
  id: string; matchNumber: number | null; matchDay: string; kickoffTime: string; endTime: string | null;
  stage: string; status: "SCHEDULED" | "LIVE" | "COMPLETED" | "CANCELLED";
  homeScore: number | null; awayScore: number | null; homePenalties: number | null; awayPenalties: number | null;
  goalScorers?: GoalScorer[] | null;
  group: { code: string } | null; venue: { id: string; name: string } | null;
  homeTeam: { id: string; name: string } | null; awayTeam: { id: string; name: string } | null;
};
type StandRow = { teamId: string; teamName: string; played: number; won: number; drawn: number; lost: number; goalsFor: number; goalsAgainst: number; goalDifference: number; points: number };
type Data = {
  name: string; season: number; slogan: string; startDate: string; endDate: string;
  publicRosterUploadEnabled: boolean;
  groups: { id: string; code: string }[]; teams: Team[]; venues: { id: string; name: string }[];
  matches: Match[]; announcements: { id: string; title: string; content: string; createdAt: string; image?: { announcementId: string } | null }[];
  standings: { code: string; rows: StandRow[] }[];
};

const dayDates = ["2026-12-19", "2026-12-26"];
const dayLabels: Record<string, string> = { "2026-12-19": "DAY 1", "2026-12-26": "DAY 2" };
const displayDate = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
const teamMark = (name: string) => name.split(/\s+/).map((part) => part[0]).join("").slice(0, 3).toUpperCase();

export default function TournamentApp({ featuredPhotos }: { featuredPhotos: FeaturedPhoto[] }) {
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("Overview");
  const [day, setDay] = useState(dayDates[0]);
  const [groupCode, setGroupCode] = useState("A");
  const [adminOpen, setAdminOpen] = useState(false);
  const [rosterTeamId, setRosterTeamId] = useState<string | null>(null);
  const [authenticated, setAuthenticated] = useState(false);
  const [notice, setNotice] = useState("");
  const [savingUploadSetting, setSavingUploadSetting] = useState(false);
  const [adminDate, setAdminDate] = useState("");
  const [publishingAnnouncement, setPublishingAnnouncement] = useState(false);
  const [fixtureStage, setFixtureStage] = useState("GROUP");
  const [savingMatch, setSavingMatch] = useState<string | null>(null);
  const [galleryRevision, setGalleryRevision] = useState(0);
  const [hasHeroGallery, setHasHeroGallery] = useState(featuredPhotos.length > 0);

  const pendingLoad = useRef<AbortController | null>(null);
  const load = useCallback(async (background = false) => {
    if (background && pendingLoad.current) return;
    pendingLoad.current?.abort();
    const request = new AbortController();
    pendingLoad.current = request;
    if (!background) setLoading(true);
    try {
      const response = await fetch("/api/tournament", { cache: "no-store", signal: request.signal });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not load tournament data.");
      if (request.signal.aborted) return;
      setData(body);
      setError("");
    } catch (e) {
      if (!background && !request.signal.aborted) {
        setError(e instanceof Error ? e.message : "Could not connect to the tournament database.");
      }
    } finally {
      if (pendingLoad.current === request) {
        pendingLoad.current = null;
        if (!background && !request.signal.aborted) setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void load();
    void fetch("/api/admin/session").then((r) => r.json()).then((body) => setAuthenticated(body.authenticated)).catch(() => {});
    const refresh = () => {
      if (document.visibilityState === "visible") void load(true);
    };
    const timer = window.setInterval(refresh, 5000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      pendingLoad.current?.abort();
      pendingLoad.current = null;
    };
  }, [load]);

  const scheduleDates = useMemo(
    () => [...new Set([...dayDates, ...(data?.matches.map((match) => match.matchDay) ?? [])])].sort(),
    [data]
  );
  const activeDay = scheduleDates.includes(day) ? day : scheduleDates[0];
  const dayMatches = data?.matches.filter((match) => match.matchDay === activeDay) ?? [];
  const adminMatches = data?.matches.filter((match) => !adminDate || match.matchDay === adminDate) ?? [];
  const rosterTeam = data?.teams.find((team) => team.id === rosterTeamId);
  const standings = data?.standings.find((group) => group.code === groupCode)?.rows ?? [];
  const latestAnnouncement = data?.announcements[0];
  const announcementImageUrl = latestAnnouncement?.image
    ? `/api/announcements/${encodeURIComponent(latestAnnouncement.image.announcementId)}/image`
    : null;
  const penaltyStandings = useMemo(() => getPenaltyPlayoffStandings(data?.matches ?? []), [data]);
  const restrictedFixture = hasRestrictedTeams(fixtureStage);
  const fixtureEligibleTeams = getAvailableTeams(fixtureStage, data);
  const playoffTeams = useMemo(() => getAvailableTeams("PENALTY_PLAYOFF", data), [data]);
  const fixtureTeamOptions = (data?.teams ?? [])
    .filter(({ id }) => !restrictedFixture || fixtureEligibleTeams.has(id))
    .map(({ id, name }) => {
      const qualification = fixtureEligibleTeams.get(id);
      return <option key={id} value={id}>{qualification ? `${qualification} · ${name}` : name}</option>;
    });
  const nextMatch = data?.matches.find((match) => match.status === "SCHEDULED");
  const nextHomeTeam = data?.teams.find((team) => team.id === nextMatch?.homeTeam?.id);
  const nextAwayTeam = data?.teams.find((team) => team.id === nextMatch?.awayTeam?.id);
  const completedCount = data?.matches.filter((match) => match.status === "COMPLETED").length ?? 0;

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setNotice("");
    const form = new FormData(event.currentTarget);
    const response = await fetch("/api/admin/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: form.get("username"), password: form.get("password") }) });
    const body = await response.json();
    if (!response.ok) { setNotice(body.error); return; }
    setAuthenticated(true); setNotice("Signed in successfully.");
    if (rosterTeamId) setAdminOpen(false);
  }

  async function logout() {
    await fetch("/api/admin/logout", { method: "POST" });
    setAuthenticated(false); setNotice("You are signed out.");
  }

  async function togglePublicRosterUpload() {
    if (!data || savingUploadSetting) return;
    setSavingUploadSetting(true);
    setNotice("");
    try {
      const response = await fetch("/api/admin/roster-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ publicRosterUploadEnabled: !data.publicRosterUploadEnabled })
      });
      const setting = await response.json();
      if (!response.ok) throw new Error(setting.error ?? "Could not save the upload setting.");
      const enabled = setting.publicRosterUploadEnabled === true;
      setData((current) => current && { ...current, publicRosterUploadEnabled: enabled });
      setNotice(enabled ? "Public player uploads are open." : "Public player uploads are closed.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not save the upload setting.");
    } finally {
      setSavingUploadSetting(false);
    }
  }

  async function updateMatch(event: FormEvent<HTMLFormElement>, match: Match) {
    event.preventDefault();
    if (savingMatch !== null) return;
    setNotice("");
    const form = new FormData(event.currentTarget);
    setSavingMatch(match.id);
    try {
      const response = await fetch(`/api/admin/matches/${match.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(form))
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Could not save the match.");
      const savedDay = body.match.matchDay as string;
      if (adminDate === match.matchDay && savedDay !== match.matchDay) setAdminDate(savedDay);
      setNotice(`Match saved for ${displayDate(savedDay)} at ${body.match.kickoffTime}.`);
      await load();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not save the match.");
    } finally {
      setSavingMatch(null);
    }
  }

  async function addTeam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setNotice(""); const formElement = event.currentTarget;
    const form = new FormData(event.currentTarget);
    const response = await fetch("/api/admin/teams", { method: "POST", body: form });
    const body = await response.json();
    if (!response.ok) { setNotice(body.error); return; }
    formElement.reset(); setNotice("Team added."); await load();
  }

  async function addAnnouncement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (publishingAnnouncement) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setNotice("");
    setPublishingAnnouncement(true);
    try {
      const response = await fetch("/api/admin/announcements", { method: "POST", body: form });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? (response.status === 413
        ? "Announcement images must be 5 MB or smaller."
        : "Could not publish the announcement."));
      formElement.reset();
      setNotice("Announcement published.");
      await load();
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : "Could not publish the announcement.");
    } finally {
      setPublishingAnnouncement(false);
    }
  }

  async function addMatch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setNotice(""); const formElement = event.currentTarget;
    const form = new FormData(event.currentTarget);
    const response = await fetch("/api/admin/matches", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(form)) });
    const body = await response.json();
    if (!response.ok) { setNotice(body.error); return; }
    formElement.reset(); setNotice("Fixture added to the schedule."); await load();
  }

  return <main className="site-shell">
    <header className="topbar">
      <a className="brand" href="#top" aria-label="KOLAO Group home"><img className="brand-logo" src="/assets/kolao-logo.png" alt="KOLAO" /></a>
      <nav className="main-nav" aria-label="Main navigation">
        {["Overview", "Schedule", "Standings", "Knockout", "Teams", "Gallery"].map((item) => <button key={item} className={tab === item ? "nav-link active" : "nav-link"} onClick={() => setTab(item)}>{item}</button>)}
      </nav>
      <button className="admin-trigger" onClick={() => { setAdminOpen(true); setNotice(""); }}>{authenticated ? "Admin panel" : "Admin sign in"}<span>↗</span></button>
    </header>

    <section className={hasHeroGallery ? "hero hero-with-gallery" : "hero"} id="top">
      <div className="hero-lights" />
      <div className="hero-copy">
        <div className="eyebrow"><span className="eyebrow-line" /> KOLAO GROUP PRESENTS <span className="eyebrow-line" /></div>
        <h1>KOLAO <em>FOOTBALL</em><br /><span>TOURNAMENT CUP</span></h1>
        <div className="season-row"><span className="star">★</span><span>2026</span><span className="star">★</span></div>
        <p className="hero-slogan">Football brings us together</p>
        <div className="hero-controls">
          <div className="hero-dates"><div><span>DAY 1</span><b>19 DEC</b></div><i /> <div><span>DAY 2</span><b>26 DEC</b></div></div>
          <button className="primary-button" onClick={() => setTab("Schedule")}>Explore match schedule <span>↓</span></button>
        </div>
      </div>
      <div className="hero-bottom"><span>VIENTIANE · LAO PDR</span><span>13 TEAMS · 3 GROUPS</span></div>
      <HeroGallery initialPhotos={featuredPhotos} revision={galleryRevision} onAvailabilityChange={setHasHeroGallery}>
        <div className="hero-ball" aria-hidden="true"><span>⚽</span></div>
        <div className="hero-side-note">ONE TEAM<br />ONE GOAL</div>
      </HeroGallery>
    </section>

    <section className="ticker" aria-label="Tournament dates"><span>⚽</span><strong>ONE TEAM. ONE GOAL.</strong><i /> <span>19 & 26 DECEMBER 2026</span><i /> <span>LET THE GAME BEGIN</span></section>

    <div className="content-wrap">
      <div className="section-heading">
        <div><p className="section-kicker">THE TOURNAMENT</p><h2>{tab === "Overview" ? "Follow every moment" : tab}</h2></div>
        <div className="live-indicator"><span /> TOURNAMENT HUB</div>
      </div>

      {error && <div className="error-banner"><span>Connection notice</span>{error}<button onClick={() => void load()}>Retry</button></div>}
      {loading && !data && <div className="loading-card"><span className="loader" /> Loading tournament information…</div>}

      {tab === "Overview" && <>
        <section className="stats-grid">
          <article className="stat-card"><span className="stat-icon">◷</span><div><small>MATCH DAYS</small><strong>02</strong><span>19 & 26 December</span></div></article>
          <article className="stat-card"><span className="stat-icon">♙</span><div><small>TEAMS</small><strong>{data?.teams.length ?? 13}</strong><span>Across 3 groups</span></div></article>
          <article className="stat-card"><span className="stat-icon">▦</span><div><small>STADIUMS</small><strong>03</strong><span>Multiple matches</span></div></article>
          <article className="stat-card"><span className="stat-icon">✓</span><div><small>COMPLETED</small><strong>{completedCount.toString().padStart(2, "0")}</strong><span>Matches played</span></div></article>
        </section>
        <section className="overview-grid">
          <article className="feature-card announcement-card">
            <div className={announcementImageUrl ? "announcement-content has-image" : "announcement-content"}>
              <div className="announcement-copy">
                <div className="section-kicker">FROM THE ORGANIZERS</div>
                <h3>{latestAnnouncement?.title ?? "Welcome to KOLAO Cup 2026"}</h3>
                <p>{latestAnnouncement?.content ?? "Follow the match schedule, results, and standings here."}</p>
              </div>
              {announcementImageUrl && (
                <div className="announcement-image-frame">
                  <img className="announcement-image" src={announcementImageUrl} alt="" />
                </div>
              )}
            </div>
          </article>
          <article className="feature-card next-card"><div className="card-topline"><span className="section-kicker">UP NEXT</span><span className="status-pill">{nextMatch ? "SCHEDULED" : "COMING SOON"}</span></div>
            <div className="next-date">{nextMatch ? displayDate(nextMatch.matchDay) : "19 DEC 2026"} <span>·</span> {nextMatch?.kickoffTime ?? "16:00"}</div>
            <div className="versus">
              <span className="versus-team">
                <TeamTile name={nextMatch?.homeTeam?.name ?? "KR F&B"} logoUrl={teamLogoUrl(nextHomeTeam)} />
                {nextMatch?.homeTeam?.name ?? "KR F&B"}
              </span>
              <span className="versus-label">VS</span>
              <span className="versus-team">
                <TeamTile name={nextMatch?.awayTeam?.name ?? "KOKKOK MOVE"} logoUrl={teamLogoUrl(nextAwayTeam)} />
                {nextMatch?.awayTeam?.name ?? "KOKKOK MOVE"}
              </span>
            </div>
            <div className="match-meta"><span>⌖ {nextMatch?.venue?.name ?? "Stadium 1"}</span><span>{nextMatch?.group?.code ? `GROUP ${nextMatch.group.code}` : "GROUP A"}</span></div>
            <button className="text-button" onClick={() => setTab("Schedule")}>View all fixtures <span>→</span></button>
          </article>
        </section>
        <section className="quick-section"><div className="section-heading compact"><div><p className="section-kicker">MATCH CENTER</p><h2>Upcoming fixtures</h2></div><button className="text-button" onClick={() => setTab("Schedule")}>Full schedule →</button></div>
          <div className="fixture-list">{(data?.matches.filter((match) => match.status !== "COMPLETED").slice(0, 4) ?? []).map((match) => <MatchRow key={match.id} match={match} />)}{!loading && data?.matches.length === 0 && <p className="empty-state">Fixtures will appear here once added by the organizers.</p>}</div>
        </section>
      </>}

      {tab === "Schedule" && <section className="panel-section">
        <div className="day-switcher">{scheduleDates.map((date) => <button key={date} className={activeDay === date ? "day-tab selected" : "day-tab"} onClick={() => setDay(date)}><small>{dayLabels[date] ?? "MATCH DAY"}</small><b>{displayDate(date)}</b></button>)}</div>
        <div className="schedule-summary"><span>{dayMatches.length} MATCHES</span><span>ALL TIMES LOCAL · VIENTIANE</span></div>
        {activeDay === "2026-12-26" && <div className="event-notices"><div><b>09:35–10:05</b><span>Opening ceremony & lunch break</span></div><div><b>13:05–13:20</b><span>Semi-final draw</span></div><div><b>14:05–14:20</b><span>Recovery break</span></div></div>}
        {dayMatches.length ? <div className="fixture-list">{dayMatches.map((match) => <MatchRow key={match.id} match={match} />)}</div> : <div className="empty-state">No matches scheduled for this date yet.</div>}
      </section>}

      {tab === "Standings" && <section className="panel-section">
        <div className="group-switcher">{["A", "B", "C"].map((code) => <button className={groupCode === code ? "group-tab selected" : "group-tab"} key={code} onClick={() => setGroupCode(code)}>GROUP {code}</button>)}</div>
        <div className="table-wrap"><table className="standings-table"><thead><tr><th>#</th><th>TEAM</th><th>PL</th><th>W</th><th>D</th><th>L</th><th>GF</th><th>GA</th><th>GD</th><th>PTS</th></tr></thead><tbody>
          {standings.map((row, index) => <tr key={row.teamId}><td><span className={index < 2 ? "rank-badge qualified" : "rank-badge"}>{String(index + 1).padStart(2, "0")}</span></td><td><strong>{row.teamName}</strong></td><td>{row.played}</td><td>{row.won}</td><td>{row.drawn}</td><td>{row.lost}</td><td>{row.goalsFor}</td><td>{row.goalsAgainst}</td><td className={row.goalDifference > 0 ? "positive" : ""}>{row.goalDifference > 0 ? `+${row.goalDifference}` : row.goalDifference}</td><td><strong>{row.points}</strong></td></tr>)}
        </tbody></table></div><p className="table-note">Win: 3 pts · Draw: 1 pt · Sorted by points, goal difference, then goals scored.</p>
        <section className="quick-section" aria-labelledby="penalty-standings-title">
          <div className="section-heading compact">
            <h2 id="penalty-standings-title">Penalty play-off</h2>
          </div>
          <div className="table-wrap">
            <table className="standings-table" aria-labelledby="penalty-standings-title">
              <thead>
                <tr><th scope="col">#</th><th scope="col">Team</th><th scope="col">Played</th><th scope="col">Penalties scored</th></tr>
              </thead>
              <tbody>
                {penaltyStandings.rows.map((row) => (
                  <tr key={row.teamId}>
                    <td><span className={row.rank === 1 && row.scored > 0 ? "rank-badge qualified" : "rank-badge"}>{row.rank ?? "–"}</span></td>
                    <td><strong>{row.name}</strong>{row.teamId === penaltyStandings.winner && <small> · Qualified for semi-finals</small>}</td>
                    <td>{row.played}</td>
                    <td><strong>{row.scored}</strong></td>
                  </tr>
                ))}
                {penaltyStandings.rows.length === 0 && (
                  <tr><td colSpan={4}>Teams will appear here once assigned to a penalty play-off match.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="table-note">
            {penaltyStandings.finished && !penaltyStandings.winner
              ? "The teams at the top are tied on penalties scored."
              : "Ranked by total penalties scored in completed play-off matches."}
          </p>
        </section>
      </section>}

      {tab === "Knockout" && <section className="panel-section knockout-section">
        <h3>Road to the final</h3>
        {[{ stage: "PENALTY_PLAYOFF", title: "Penalty shoot-out play-offs" }, { stage: "SEMIFINAL", title: "Semi-finals" }, { stage: "FINAL", title: "Championship final" }].map((round) => {
          const roundMatches = data?.matches.filter((match) => match.stage === round.stage) ?? [];
          return <div className="round-block" key={round.stage}><h4>{round.title}</h4>{roundMatches.map((match) => <div key={match.id}><p className="knockout-match-date">{displayDate(match.matchDay)}</p><MatchRow match={match} /></div>)}</div>;
        })}
      </section>}

      {tab === "Teams" && data && <TeamDirectory groups={data.groups} teams={data.teams} onOpenRoster={(id) => {
        setRosterTeamId(id);
        void load();
      }} />}

      {tab === "Gallery" && <Gallery authenticated={authenticated} onPhotosChanged={() => setGalleryRevision((revision) => revision + 1)} />}

      <section className="closing-banner"><div className="closing-ball">⚽</div><div><span>THE SPIRIT OF KOLAO</span><h2>Football brings us together.</h2></div><span className="closing-star">✦</span></section>
    </div>

    <footer className="footer"><a className="brand footer-brand" href="#top"><img className="brand-logo" src="/assets/kolao-logo.png" alt="KOLAO" /></a><p>KOLAO FOOTBALL TOURNAMENT CUP 2026</p><span>ONE TEAM · ONE GOAL</span></footer>

    {rosterTeam && !adminOpen && (
      <TeamRoster
        key={rosterTeam.id}
        team={rosterTeam}
        authenticated={authenticated}
        publicUploadEnabled={data?.publicRosterUploadEnabled === true}
        onClose={() => setRosterTeamId(null)}
        onSignIn={() => { setNotice(""); setAdminOpen(true); }}
        onUpdate={load}
      />
    )}

    {adminOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setAdminOpen(false); }}>
      <section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="admin-title">
        <div className="modal-heading"><div><p className="section-kicker">TOURNAMENT MANAGEMENT</p><h2 id="admin-title">{authenticated ? "Admin dashboard" : "Admin sign in"}</h2></div><button className="close-button" onClick={() => setAdminOpen(false)} aria-label="Close">×</button></div>
        {notice && <div className="notice-banner" role="status">{notice}</div>}
        {!authenticated ? <form className="admin-form login-form" onSubmit={login}><label>Username<input name="username" autoComplete="username" required /></label><label>Password<input name="password" type="password" autoComplete="current-password" required /></label><button className="primary-button full-width">Sign in securely <span>→</span></button><small>Admin credentials are configured in the local .env file.</small></form> : <>
          <div className="admin-actions"><span className="signed-in"><i /> ADMIN ACCESS ACTIVE</span><button className="text-button" onClick={() => void logout()}>Sign out</button></div>
          <div className="admin-roster-setting">
            <div>
              <strong>Public player uploads</strong>
              <p>Allow visitors to add players, upload rosters and set a team's first logo without signing in.</p>
            </div>
            <button type="button" className="roster-upload-toggle"
              aria-label="Public player uploads"
              aria-pressed={data?.publicRosterUploadEnabled === true}
              disabled={!data || savingUploadSetting}
              onClick={() => void togglePublicRosterUpload()}>
              {savingUploadSetting ? "Saving…" : data?.publicRosterUploadEnabled ? "Open" : "Closed"}
            </button>
          </div>
          <nav className="admin-tabs" aria-label="Admin sections"><a href="#admin-scores">Schedule & results</a><a href="#admin-teams">Teams & players</a><a href="#admin-news">Announcement</a></nav>
          <div className="admin-scroll">
            <section id="admin-scores" className="admin-section">
              <h3>Match schedule & results</h3>
              <p>Change the date, time or score and select Save match. Times are local to Vientiane.</p>
              <label className="admin-date-filter">Filter by date
                <select value={adminDate} onChange={(event) => setAdminDate(event.target.value)} disabled={savingMatch !== null}>
                  <option value="">All dates</option>
                  {scheduleDates.map((date) => <option key={date} value={date}>{displayDate(date)}</option>)}
                </select>
              </label>
              {data && adminMatches.length === 0 && <p>No matches for this date.</p>}
              <div className="admin-match-list">
                {adminMatches.map((match) => <MatchEditor key={match.id}
                  match={match}
                  dateLabel={displayDate(match.matchDay)}
                  teams={data?.teams ?? []}
                  eligibleTeams={match.stage === "PENALTY_PLAYOFF" ? playoffTeams :
                    match.stage === "SEMIFINAL" ? getAvailableTeams("SEMIFINAL", data, match.id) : null}
                  venues={data?.venues ?? []}
                  busy={savingMatch !== null}
                  saving={savingMatch === match.id}
                  onSubmit={(event) => void updateMatch(event, match)}
                />)}
              </div>
            </section>
            <section id="admin-teams" className="admin-section">
              <h3>Register a team</h3>
              <form className="admin-form grid-form" onSubmit={addTeam}>
                <label>Team name<input name="name" required maxLength={80} /></label>
                <label>Department<input name="department" /></label>
                <label>Group<select name="groupCode">
                  <option value="">Unassigned</option>
                  {data?.groups.map((group) => <option key={group.id} value={group.code}>{group.code}</option>)}
                </select></label>
                <label>Team logo (optional)<input name="logo" type="file" accept={teamLogoAccept} />
                  <small>PNG, JPEG or WebP, up to 1 MB.</small>
                </label>
                <button className="primary-button">Add team <span>+</span></button>
              </form>
              <button className="text-button admin-roster-shortcut" type="button" onClick={() => {
                setAdminOpen(false);
                setTab("Teams");
              }}>Open Teams to add or import players <span aria-hidden="true">→</span></button>
            </section>
            <section className="admin-section">
              <h3>Schedule a match</h3>
              <p>Create a fixture and add it to the match center.</p>
              <form className="admin-form grid-form" onSubmit={addMatch} onReset={() => setFixtureStage("GROUP")}>
                <label>Date<input name="matchDay" type="date" required /></label>
                <label>Kick-off<input name="kickoffTime" type="time" required /></label>
                <label>Venue
                  <select name="venueId" required>
                    <option value="">Choose venue</option>
                    {data?.venues.map((venue) => <option key={venue.id} value={venue.id}>{venue.name}</option>)}
                  </select>
                </label>
                <label>Stage
                  <select name="stage" value={fixtureStage} onChange={(event) => setFixtureStage(event.target.value)}>
                    <option value="GROUP">Group</option>
                    <option value="PENALTY_PLAYOFF">Penalty play-off</option>
                    <option value="SEMIFINAL">Semi-final</option>
                    <option value="FINAL">Final</option>
                  </select>
                </label>
                <label>Group
                  <select name="groupCode">
                    <option value="">Not in a group</option>
                    {data?.groups.map((group) => <option key={group.id} value={group.code}>{group.code}</option>)}
                  </select>
                </label>
                {(["home", "away"] as const).map((side) => (
                  <label key={side}>{side === "home" ? "Home team" : "Away team"}
                    <select key={restrictedFixture ? fixtureStage : "all"} name={`${side}TeamId`} required defaultValue="">
                      <option value="">{restrictedFixture ? "Choose an eligible team" : "Choose team"}</option>
                      {fixtureTeamOptions}
                    </select>
                  </label>
                ))}
                <button className="primary-button">Add fixture <span>+</span></button>
              </form>
            </section>
            <section id="admin-news" className="admin-section">
              <h3>Publish announcement</h3>
              <form className="admin-form" onSubmit={addAnnouncement}>
                <label>Title<input name="title" required maxLength={120} disabled={publishingAnnouncement} /></label>
                <label>Message<textarea name="content" required rows={3} maxLength={1000} disabled={publishingAnnouncement} /></label>
                <label>Image (optional)
                  <input name="image" type="file" accept="image/png,image/jpeg,image/webp" disabled={publishingAnnouncement} />
                  <small>PNG, JPEG or WebP, up to 5 MB.</small>
                </label>
                <button className="primary-button" disabled={publishingAnnouncement}>
                  {publishingAnnouncement ? "Publishing…" : "Publish update"} <span>→</span>
                </button>
              </form>
            </section>
          </div>
        </>}
      </section>
    </div>}
  </main>;
}

function TeamDirectory({ groups, teams, onOpenRoster }: {
  groups: Data["groups"];
  teams: Team[];
  onOpenRoster: (id: string) => void;
}) {
  const teamsByGroup = new Map<string, Team[]>(groups.map(({ code }) => [code, []]));
  const ungrouped: Team[] = [];
  for (const team of teams) {
    const groupTeams = team.group && teamsByGroup.get(team.group.code);
    (groupTeams ?? ungrouped).push(team);
  }
  const sections = [...teamsByGroup].map(([code, members]) => ({ title: `Group ${code}`, members }));
  if (ungrouped.length) sections.push({ title: "Unassigned teams", members: ungrouped });

  if (!sections.length) return <p>No teams listed.</p>;

  return <div className="team-directory">
    {sections.map(({ title, members }) => <section className="team-group-panel" key={title}>
      <header className="team-group-header">
        <h3>{title}</h3>
        <span>{members.length} {members.length === 1 ? "team" : "teams"}</span>
      </header>
      {members.length ? <ul className="team-group-list">
        {members.map((team) => {
          const players = team.players ?? [];
          const count = team._count?.players ?? players.length;
          return <li className="team-entry-card" key={team.id}>
            <button className="team-entry" type="button" aria-label={`Open roster for ${team.name}`} aria-haspopup="dialog" onClick={() => onOpenRoster(team.id)}>
              {team.logo
                ? <img className="team-card-logo" src={teamLogoUrl(team)} alt="" loading="lazy" />
                : <TeamTile name={team.name} large />}
              <span className="team-entry-details">
                <strong>{team.name}</strong>
                {team.department && <span>{team.department}</span>}
                <span>{count} {count === 1 ? "player" : "players"}</span>
              </span>
              <span className="team-entry-arrow" aria-hidden="true" />
            </button>
            {players.length ? <ul className="team-entry-roster" aria-label={`Players for ${team.name}`}>
              {players.map((player) => <li key={player.id}>
                <span className="team-entry-number">
                  {player.shirtNumber == null ? "–" : `#${player.shirtNumber}`}
                </span>
                <span className="team-entry-player">
                  {player.name}
                  {player.position && <small>{player.position}</small>}
                </span>
              </li>)}
            </ul> : <p className="team-entry-empty">No players listed.</p>}
          </li>;
        })}
      </ul> : <p className="team-group-empty">No teams listed.</p>}
    </section>)}
  </div>;
}

function teamLogoUrl(team: Team | undefined) {
  if (team?.logo) {
    return `/api/teams/${encodeURIComponent(team.id)}/logo?v=${encodeURIComponent(team.logo.updatedAt)}`;
  }
}

function TeamTile({ name, large = false, logoUrl }: { name: string; large?: boolean; logoUrl?: string }) {
  const className = large ? "team-tile large" : "team-tile";
  return logoUrl
    ? <img className={`${className} team-tile-logo`} src={logoUrl} alt="" />
    : <span className={className}><b>{teamMark(name)}</b></span>;
}

function MatchRow({ match }: { match: Match }) {
  const statusLabel = match.status === "COMPLETED" ? "FULL TIME" : match.status === "LIVE" ? "LIVE" : match.status === "CANCELLED" ? "CANCELLED" : "UPCOMING";
  return <article className="match-row">
    <div className="match-time"><b>{match.kickoffTime}</b><span>{match.endTime ?? "45 MIN"}</span></div>
    <div className="match-place"><strong>{match.venue?.name ?? "Venue TBC"}</strong><span>{match.group ? `GROUP ${match.group.code}` : match.stage.replaceAll("_", " ")}</span></div>
    <div className="match-teams"><span>{match.homeTeam?.name ?? "To be decided"}</span><div className="match-score">{match.homeScore ?? "–"}<i>:</i>{match.awayScore ?? "–"}{match.homePenalties != null && match.awayPenalties != null && <small>PK {match.homePenalties}–{match.awayPenalties}</small>}</div><span>{match.awayTeam?.name ?? "To be decided"}</span></div>
    <div className={`match-status ${match.status.toLowerCase()}`}><i />{statusLabel}</div>
    {match.goalScorers?.length && (match.status === "LIVE" || match.status === "COMPLETED") ? (
      <div className="match-goal-scorers">
        {(["home", "away"] as const).map((side) => {
          const scorers = match.goalScorers?.filter((scorer) => scorer.side === side) ?? [];
          const team = side === "home" ? match.homeTeam : match.awayTeam;
          return scorers.length > 0 && <p key={side}>
            <strong>{team?.name ?? (side === "home" ? "Home" : "Away")}</strong>
            <span>{scorers.map(({ name, goals }) => goals === 1 ? name : `${name} (${goals})`).join(", ")}</span>
          </p>;
        })}
      </div>
    ) : null}
  </article>;
}

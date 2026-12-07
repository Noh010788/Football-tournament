# KOLAO Football Tournament Website - Tech Stack

## Objective

Build a responsive website for KOLAO Group Football Tournament Cup 2026. The site shows tournament schedules, teams, match results, group standings, penalty shoot-outs, semi-finals, the final, and organizer announcements. Admin users manage tournament information.

## Website requirements

### 1. User roles

- **General visitors:** View teams, match schedules, match results, and standings.
- **Admin:** Manage tournament details, teams, players, schedules, match results, and announcements.

### 2. Core functions

- Create and manage tournament details: name, dates, venues, and rules.
- Register and manage teams and players.
- Configure tournament formats: group stage, round-robin, or knockout.
- Create match schedules and display dates, times, and stadiums.
- Record match results and calculate group standings.
- Display team rankings, goals for/against, and past results.
- Publish news and announcements from the organizers.

### 3. System requirements

- Work well on mobile phones and desktop computers.
- Protect Admin access with secure authentication.
- Back up data and show clear validation messages when entered data is invalid.
- Load pages quickly and present information clearly.

## Recommended stack

| Layer | Technology | Purpose |
|---|---|---|
| Frontend | Next.js (App Router) + TypeScript | Public tournament pages and the admin interface |
| Styling | Global CSS + CSS variables | Responsive layouts, event branding, and consistent styling |
| Backend/API | Next.js Route Handlers / Server Actions | Securely read and update tournament data |
| Database | PostgreSQL | Store teams, players, groups, venues, matches, results, and announcements |
| Database access | Prisma ORM | Define the data model, run migrations, and query PostgreSQL |
| Admin authentication | Signed server-side session cookie | Restrict changes to staff with the configured Admin login |
| Local runtime | Docker Desktop + Docker Compose | Run the app, PostgreSQL, and daily backup service in containers |
| Hosting | Company server or cloud hosting | Run the web application and connect it to PostgreSQL |
| Version control | Git | Track source code and changes |

## Architecture

```text
Visitors and Admins
        |
        v
Next.js website and API
        |
        v
Prisma ORM
        |
        v
PostgreSQL database
        |
        +------ Daily backup container -> local backups folder
```

The browser communicates with the Next.js application and never connects directly to PostgreSQL. Keep database credentials in server-side environment variables and do not commit them to Git.

## Database requirements

Use PostgreSQL directly; Supabase is not required. PostgreSQL can run on a company-managed server or on a separate PostgreSQL hosting service.

Suggested core tables:

- `tournaments` - tournament name, year, dates, and status
- `teams` - team name, department, and logo
- `players` - player name, shirt number, position, and team
- `groups` - group name, such as A, B, or C
- `venues` - stadium name and location
- `matches` - teams, group/round, venue, kickoff time, status, goals, and penalty scores
- `announcements` - published organizer updates

Calculate group standings from completed match results so the displayed table stays consistent with match records. The initial scoring rule is win 3 points, draw 1, loss 0; confirm the official tie-break rules before using automatic ranking for the tournament.

## Tournament data included

- Match days on 19 and 26 December 2026
- Three stadiums and Groups A, B, and C
- Teams and group fixtures transcribed from the supplied schedule image
- Penalty play-off slots, semi-finals, and the championship final; Admin can assign teams to TBD slots

Confirm unclear fixture details and the knockout draw with the organizers before publishing final results.

## Docker development

- `app` runs the Next.js website and API on `http://localhost:3007`.
- `db` runs PostgreSQL and stores persistent data in the `postgres_data` Docker volume. Its host port is bound to `localhost:5433` for local development.
- `backup` creates a PostgreSQL dump every 24 hours in the local `backups/` folder and removes backups older than seven days.
- The local `.env` file holds database and Admin secrets and is excluded from Git.
- Keep PostgreSQL private; do not expose its port to the public internet.

## Initial implementation choice

**Next.js + TypeScript + Global CSS + Prisma + PostgreSQL + Docker Compose**
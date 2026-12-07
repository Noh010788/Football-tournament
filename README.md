# KOLAO Football Tournament Cup 2026

Tournament website for the KOLAO Group event on 19 and 26 December 2026.

## Run with Docker Desktop

1. Make sure Docker Desktop shows **Engine running**. A local `.env` file is already prepared; it contains the database and Admin credentials. Keep it private and change the values before deployment.
2. From this folder, run:

   ```powershell
   docker compose up --build -d
   ```

3. Open [http://localhost:3007](http://localhost:3007).
4. Sign in with the `ADMIN_USER` and `ADMIN_PASSWORD` values in `.env` to manage match scores, teams, players, schedules, and announcements.

To view startup logs, run `docker compose logs -f app`. To stop the website and database while keeping database data, run `docker compose down`. Database files live in the `postgres_data` Docker volume. A backup service writes daily PostgreSQL dumps to `backups/` and keeps the most recent seven days.

## Services

- `app`: Next.js application and admin API
- `db`: PostgreSQL database

The PostgreSQL port is available locally on `localhost:5433`; the website is available locally on `localhost:3007` (mapped to port 3000 in the app container). Do not expose the database port to the public internet. Keep the generated `backups/` directory in a separate backup location before deployments or major database changes.

## Tournament behavior

- The seed data includes the teams, groups, venues, and fixtures transcribed from the supplied schedule image.
- Group standings are calculated from completed matches: win 3 points, draw 1, loss 0; tie-break order is points, goal difference, goals scored, then team name.
- Knockout slots start as TBD; an Admin can assign teams and record scores as the organizers confirm them.
- Confirm the official tie-break rules and any unclear fixture details before using the site as the final tournament source.

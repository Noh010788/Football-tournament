import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const teamRows = [
  ["KR F&B", "A"], ["KOKKOK MOVE", "A"], ["KDC-X", "A"], ["LGP MAX", "A"],
  ["IB", "B"], ["TLLW", "B"], ["LAOODDO", "B"], ["KKFC", "B"],
  ["JJN", "C"], ["KOLAO KDC", "C"], ["LGP DC TP", "C"], ["R&D CK & FOODWORLD", "C"], ["KOLAO HQ", "C"]
] as const;

async function main() {
  const tournament = await prisma.tournament.upsert({
    where: { slug: "kolao-cup-2026" },
    update: {},
    create: {
      slug: "kolao-cup-2026",
      name: "KOLAO Football Tournament Cup",
      season: 2026,
      slogan: "Football Brings Us Together",
      startDate: "2026-12-19",
      endDate: "2026-12-26"
    }
  });

  const groups = new Map<string, string>();
  for (const code of ["A", "B", "C"]) {
    const group = await prisma.group.upsert({
      where: { tournamentId_code: { tournamentId: tournament.id, code } },
      update: {},
      create: { tournamentId: tournament.id, code }
    });
    groups.set(code, group.id);
  }

  const teams = new Map<string, string>();
  for (const [name, code] of teamRows) {
    const team = await prisma.team.upsert({
      where: { tournamentId_name: { tournamentId: tournament.id, name } },
      update: { groupId: groups.get(code) },
      create: { tournamentId: tournament.id, name, groupId: groups.get(code) }
    });
    teams.set(name, team.id);
  }

  const venues = new Map<string, string>();
  for (const name of ["Stadium 1", "Stadium 2", "Stadium 3"]) {
    const venue = await prisma.venue.upsert({
      where: { tournamentId_name: { tournamentId: tournament.id, name } },
      update: {},
      create: { tournamentId: tournament.id, name }
    });
    venues.set(name, venue.id);
  }

  const fixtures = [
    ["d1-m1", 1, "2026-12-19", "16:00", "16:45", "Stadium 1", "A", "KR F&B", "KOKKOK MOVE"],
    ["d1-m2", 2, "2026-12-19", "16:00", "16:45", "Stadium 2", "C", "JJN", "KOLAO KDC"],
    ["d1-m3", 3, "2026-12-19", "16:50", "17:35", "Stadium 1", "B", "IB", "TLLW"],
    ["d1-m4", 4, "2026-12-19", "16:50", "17:35", "Stadium 2", "C", "LGP DC TP", "R&D CK & FOODWORLD"],
    ["d1-m5", 5, "2026-12-19", "17:40", "18:25", "Stadium 1", "A", "KDC-X", "LGP MAX"],
    ["d1-m6", 6, "2026-12-19", "17:40", "18:25", "Stadium 2", "C", "JJN", "KOLAO HQ"],
    ["d1-m7", 7, "2026-12-19", "18:30", "19:15", "Stadium 1", "B", "LAOODDO", "KKFC"],
    ["d1-m8", 8, "2026-12-19", "18:30", "19:15", "Stadium 2", "C", "KOLAO KDC", "LGP DC TP"],
    ["d2-s1-0800", 9, "2026-12-26", "08:00", "08:45", "Stadium 1", "A", "KR F&B", "KDC-X"],
    ["d2-s2-0800", 10, "2026-12-26", "08:00", "08:45", "Stadium 2", "B", "IB", "LAOODDO"],
    ["d2-s3-0800", 11, "2026-12-26", "08:00", "08:45", "Stadium 3", "C", "JJN", "R&D CK & FOODWORLD"],
    ["d2-s1-0850", 12, "2026-12-26", "08:50", "09:35", "Stadium 1", "A", "KOKKOK MOVE", "LGP MAX"],
    ["d2-s2-0850", 13, "2026-12-26", "08:50", "09:35", "Stadium 2", "B", "TLLW", "KKFC"],
    ["d2-s3-0850", 14, "2026-12-26", "08:50", "09:35", "Stadium 3", "C", "KOLAO KDC", "KOLAO HQ"],
    ["d2-s1-1005", 15, "2026-12-26", "10:05", "10:50", "Stadium 1", "A", "KR F&B", "LGP MAX"],
    ["d2-s2-1005", 16, "2026-12-26", "10:05", "10:50", "Stadium 2", "B", "IB", "KKFC"],
    ["d2-s3-1005", 17, "2026-12-26", "10:05", "10:50", "Stadium 3", "C", "R&D CK & FOODWORLD", "KOLAO HQ"],
    ["d2-s1-1055", 18, "2026-12-26", "10:55", "11:40", "Stadium 1", "A", "KOKKOK MOVE", "KDC-X"],
    ["d2-s2-1055", 19, "2026-12-26", "10:55", "11:40", "Stadium 2", "B", "TLLW", "LAOODDO"],
    ["d2-s3-1055", 20, "2026-12-26", "10:55", "11:40", "Stadium 3", "C", "JJN", "LGP DC TP"],
    ["d2-s1-1145", 21, "2026-12-26", "11:45", "12:30", "Stadium 1", "C", "KOLAO KDC", "R&D CK & FOODWORLD"],
    ["d2-s2-1145", 22, "2026-12-26", "11:45", "12:30", "Stadium 2", "C", "LGP DC TP", "KOLAO HQ"]
  ] as const;

  for (const [seedKey, matchNumber, matchDay, kickoffTime, endTime, venueName, groupCode, homeName, awayName] of fixtures) {
    await prisma.match.upsert({
      where: { tournamentId_seedKey: { tournamentId: tournament.id, seedKey } },
      update: {},
      create: {
        tournamentId: tournament.id,
        seedKey,
        matchNumber,
        matchDay,
        kickoffTime,
        endTime,
        stage: "GROUP",
        groupId: groups.get(groupCode),
        venueId: venues.get(venueName),
        homeTeamId: teams.get(homeName),
        awayTeamId: teams.get(awayName)
      }
    });
  }

  const knockoutFixtures = [
    ["pk-1", null, "PENALTY_PLAYOFF", "12:35", "12:45", "Stadium 1", "Penalty shoot-out PK-1"],
    ["pk-2", null, "PENALTY_PLAYOFF", "12:45", "12:55", "Stadium 1", "Penalty shoot-out PK-2"],
    ["pk-3", null, "PENALTY_PLAYOFF", "12:55", "13:05", "Stadium 1", "Penalty shoot-out PK-3"],
    ["semi-1", 23, "SEMIFINAL", "13:20", "14:05", "Stadium 1", "Semi-final 1"],
    ["semi-2", 24, "SEMIFINAL", "13:20", "14:05", "Stadium 2", "Semi-final 2"],
    ["final", 25, "FINAL", "14:20", "15:05", "Stadium 1", "Championship Final"]
  ] as const;
  for (const [seedKey, matchNumber, stage, kickoffTime, endTime, venueName, notes] of knockoutFixtures) {
    await prisma.match.upsert({
      where: { tournamentId_seedKey: { tournamentId: tournament.id, seedKey } },
      update: {},
      create: {
        tournamentId: tournament.id, seedKey, matchNumber, matchDay: "2026-12-26", kickoffTime,
        endTime, stage, venueId: venues.get(venueName), notes
      }
    });
  }

  await prisma.announcement.upsert({
    where: { id: "kolao-welcome" },
    update: {},
    create: {
      id: "kolao-welcome",
      tournamentId: tournament.id,
      title: "Welcome to KOLAO Cup 2026",
      content: "Follow the match schedule, results, and standings here.",
      published: true
    }
  });
}

main().finally(async () => prisma.$disconnect());

import { readFile } from "node:fs/promises";
import { Prisma, PrismaClient } from "@prisma/client";
import { parseRosterWorkbook, RosterInputError } from "../lib/roster-workbook";

const prisma = new PrismaClient();
const workbookPath = process.env.STAFF_WORKBOOK_PATH ?? "/staff-import/staff(2).xls";

async function importStaff() {
  const bytes = await readFile(workbookPath).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (!bytes) {
    console.info("Staff workbook is not mounted. Keeping the current staff reference table.");
    return;
  }

  const staff = new Map<string, Prisma.StaffMemberCreateManyInput>();
  for (const { row, staffCode, staffName, company, department, nation } of parseRosterWorkbook(bytes, false)) {
    if (staffCode.length > 64) throw new RosterInputError(`Row ${row}: invalid Staff code.`);
    if (!staff.has(staffCode)) {
      staff.set(staffCode, { code: staffCode, name: staffName, company, department, nation });
    }
  }
  const entries = [...staff.values()];

  await prisma.$transaction(async (tx) => {
    await tx.staffMember.deleteMany();
    for (let start = 0; start < entries.length; start += 5000) {
      await tx.staffMember.createMany({ data: entries.slice(start, start + 5000) });
    }
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 15000 });
  console.info(`Imported ${entries.length} staff codes into PostgreSQL.`);
}

importStaff()
  .catch((error: unknown) => {
    console.error("Staff reference import failed:", error instanceof Error ? error.message : "Unknown error");
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

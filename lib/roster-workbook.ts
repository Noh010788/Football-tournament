import { read, utils } from "xlsx";

export class RosterInputError extends Error {}

const staffHeaders = ["staffcode", "employeecode", "employeeno", "empcode", "saffcode", "employee"];
const shirtHeaders = ["nameofshirts", "nameofshirt", "shirtname", "jerseyname"];
const numberHeaders = ["number", "shirtnumber", "jerseynumber"];
const maxBytes = 5 * 1024 * 1024;

function headerKey(value: string) {
  return value.normalize("NFKC").split("(")[0].toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function normalizeStaffCode(value: string) {
  return value.normalize("NFKC").replace(/[\u200B-\u200D\u2060\uFEFF]/g, "").trim().toUpperCase();
}

export async function parseUpload(request: Request, roster: boolean) {
  if (Number(request.headers.get("content-length")) > maxBytes + 65536) {
    throw new RosterInputError("The file must be 5 MB or smaller.");
  }
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || !/\.(xlsx?|csv)$/i.test(file.name) || file.size === 0 || file.size > maxBytes) {
    throw new RosterInputError("Choose a non-empty .xls, .xlsx or .csv file up to 5 MB.");
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  return { records: parseRosterWorkbook(bytes, roster), teamId: String(form?.get("teamId") ?? "") };
}

export function parseRosterWorkbook(bytes: Uint8Array, roster: boolean) {
  if (!bytes.length || bytes.length > maxBytes) {
    throw new RosterInputError("The workbook must be non-empty and 5 MB or smaller.");
  }
  const maxRows = roster ? 200 : 50000;
  let workbook;
  try {
    workbook = read(bytes, { type: "array", raw: true, sheetRows: maxRows + 12 });
  } catch {
    throw new RosterInputError("The spreadsheet could not be read.");
  }

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const range = sheet["!ref"];
    if (!range) continue;
    const bounds = utils.decode_range(range);
    if (bounds.e.c > 255) continue;
    const rows = utils.sheet_to_json<string[]>(sheet, {
      header: 1, raw: false, defval: "", blankrows: true
    });
    for (let index = 0; index < Math.min(10, rows.length); index++) {
      const labels = rows[index].map(headerKey);
      const code = staffHeaders.map((header) => labels.indexOf(header)).find((column) => column >= 0) ?? -1;
      const shirt = labels.findIndex((label) => shirtHeaders.includes(label));
      const number = labels.findIndex((label) => numberHeaders.includes(label));
      if (code < 0 || (roster && (shirt < 0 || number < 0))) continue;
      const name = labels.findIndex((label) => ["name", "fullname", "staffname", "employeename"].includes(label));
      const company = labels.indexOf("company");
      const department = labels.indexOf("department");
      const nation = labels.findIndex((label) => ["nation", "nationality"].includes(label));
      // The grouped Employee header can span the code and unlabelled name cells.
      const employeeNameColumns = labels[code] === "employee" && company > code + 1
        ? labels.slice(code + 1, company).flatMap((label, index) => label ? [] : [code + 1 + index])
        : [];
      const records = rows.slice(index + 1).map((cells, offset) => {
        const value = (column: number) => cells[column]?.trim() ?? "";
        return {
          row: bounds.s.r + index + offset + 2,
          staffCode: normalizeStaffCode(value(code)),
          shirtName: value(shirt),
          number: value(number),
          staffName: (name >= 0 ? value(name) : employeeNameColumns.map(value).find(Boolean)) || null,
          company: value(company) || null,
          department: value(department) || null,
          nation: value(nation) || null
        };
      }).filter((record) => record.staffCode || (roster && (record.shirtName || record.number)));
      if (!records.length || records.length > maxRows || bounds.e.r >= maxRows + 11) {
        throw new RosterInputError(`Include between 1 and ${maxRows} data rows.`);
      }
      return records;
    }
  }
  throw new RosterInputError(roster
    ? "Missing columns: Staff code, Name of Shirts, Number."
    : "Missing the Employee or Staff code column.");
}

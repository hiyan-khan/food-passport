import { dryRunImport, commitImportPlan, rollbackImport } from "../app/catalog/domain.mjs";

export function parseCsv(text) {
  const rows = []; let row = [], cell = "", quoted = false;
  const input = String(text || "").replace(/^\uFEFF/, "");
  for (let index = 0; index < input.length; index++) {
    const char = input[index];
    if (quoted) {
      if (char === '"' && input[index + 1] === '"') { cell += '"'; index++; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell === "") quoted = true;
    else if (char === ",") { row.push(cell); cell = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[index + 1] === "\n") index++;
      row.push(cell); cell = ""; if (row.some((part) => part.trim())) rows.push(row); row = [];
    } else cell += char;
  }
  if (quoted) throw new Error("unterminated_csv_quote");
  if (cell.length || row.length) { row.push(cell); if (row.some((part) => part.trim())) rows.push(row); }
  if (!rows.length) return [];
  const headers = rows.shift().map((header) => header.trim());
  return rows.map((values) => Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""])));
}

export function normalizeImportInput(input, format = "json") {
  const type = format.toLowerCase();
  if (type === "json") {
    const parsed = typeof input === "string" ? JSON.parse(input) : input;
    if (Array.isArray(parsed)) return parsed;
    if (Array.isArray(parsed?.restaurants)) return parsed.restaurants;
    throw new Error("json_must_contain_restaurant_array");
  }
  if (type === "csv") return parseCsv(input);
  if (["xlsx", "xls", "excel"].includes(type)) {
    if (Array.isArray(input)) return input;
    if (Array.isArray(input?.rows)) return input.rows;
    throw new Error("excel_parser_adapter_required");
  }
  throw new Error("unsupported_import_format");
}

export function planRestaurantImport(existingRows, input, format, options = {}) {
  try { return dryRunImport(existingRows, normalizeImportInput(input, format), options); }
  catch (error) {
    return { mode: "dry-run", validation: { valid: false, accepted: [], duplicates: [], errors: [{ row: 0, code: error.message }] }, summary: { existing: existingRows.length, accepted: 0, duplicates: 0, errors: 1, proposed: existingRows.length }, before: existingRows, proposed: existingRows };
  }
}

export { commitImportPlan, rollbackImport };


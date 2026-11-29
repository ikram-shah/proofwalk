const CSV_COLUMNS = ["call_id", "structure_id", "rated_at", "element", "defect", "cs", "quantity", "unit", "location", "label", "recheck", "source", "model", "edited", "note", "certified"] as const;
export type CsvRow = Record<(typeof CSV_COLUMNS)[number], string>;

/** RFC 4180 field; formula-leading values are prefixed with ' to block CSV injection. */
function csvField(v: string): string {
  let s = v ?? "";
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}
export function toCsv(rows: CsvRow[]): string {
  const lines = [CSV_COLUMNS.join(",")];
  for (const r of rows) lines.push(CSV_COLUMNS.map((c) => csvField(r[c])).join(","));
  return lines.join("\r\n") + "\r\n";
}

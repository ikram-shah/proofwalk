export const CSV_COLUMNS = ["finding_id", "building", "component", "location", "class", "tag", "rule", "cite", "text", "original_note", "label", "guard_state", "owner_due", "ahj_due", "source", "model", "signed_off"] as const;
export type CsvRow = Record<(typeof CSV_COLUMNS)[number], string>;

/** RFC 4180 field; formula-leading values are prefixed with ' to block CSV injection. */
export function csvField(v: string): string {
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

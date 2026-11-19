import { NOTICES } from "./spec";

export type NoticeKind = "owner" | "ahj";
/** Fill a notice template; unfilled slots render as [slot]. No model writes notices. */
export function fillTemplate(tpl: string, slots: Record<string, string | undefined>): string {
  return tpl.replace(/\{\{([A-Za-z]+)\}\}/g, (_, k: string) => (slots[k] != null && slots[k] !== "" ? String(slots[k]) : `[${k}]`));
}
export function notice(kind: NoticeKind, slots: Record<string, string | undefined>): { subject: string; body: string } {
  const t = (NOTICES.templates as Record<NoticeKind, { subject: string; body: string }>)[kind];
  return { subject: fillTemplate(t.subject, slots), body: fillTemplate(t.body, slots) };
}

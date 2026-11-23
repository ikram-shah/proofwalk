// Baselines that run offline in CI. Neither uses the rule pack's thresholds: they stand in for keyword rules and a form error checker.

/** Keyword severity rules: the kind of table a rules engine would carry. Reads no numbers. */
export function keywordCs(note: string): number {
  const t = note.toLowerCase();
  if (/structural review|free flow/.test(t)) return 4;
  if (/section loss|loss of section|pack rust|wide|heavy|rust stain|deep|split|restricted|not arrested/.test(t)) return 3;
  if (/crack|spall|rust|corro|efflo|leach|leak|drip|delam|exposed|bulg|debris|restrict/.test(t)) return 2;
  return 1;
}

/** Regex form checker (stands in for a rule-based entry "Error Checker"): static, keyword-triggered required fields. */
export function regexMissing(note: string): number[] {
  const t = note.toLowerCase(); const out: number[] = [];
  if (!/\b(span|spn|pier|girder|joint|jt|abut\w*|bearing|brg|column|col|cap|soffit|curb|flange|web)\b/.test(t)) out.push(2);
  if (!/\d+(\.\d+)?\s*(sf|sq ?ft|ft|lf|each|ea)\b/.test(t)) out.push(3);
  if (/crack/.test(t) && !/\d*\.\d+\s*(in|")/.test(t)) out.push(4);
  if (/section loss|loss of section/.test(t) && !/remaining|thk|thickness/.test(t)) out.push(5);
  if (/spall/.test(t) && !/(deep|dia|across)/.test(t)) out.push(7);
  return out;
}

export function estimateUtf8(s: string): number { return new TextEncoder().encode(s).length; }

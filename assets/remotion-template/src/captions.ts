import type { Caption } from './types';

export function buildCaptions(text: string, durationMs: number, maxChars = 64): Caption[] {
  const normalized = String(text || '').replace(/\s+/g, ' ').trim();
  if (!normalized || durationMs <= 0) return [];

  const tokens = normalized.split(/(?<=[.!?;:,])\s+|\s+/);
  const parts: string[] = [];
  let current = '';
  for (const token of tokens) {
    const candidate = current ? `${current} ${token}` : token;
    if (candidate.length <= maxChars) {
      current = candidate;
      continue;
    }
    if (current) parts.push(current);
    current = token;
  }
  if (current) parts.push(current);

  const totalWeight = parts.reduce((sum, part) => sum + Math.max(part.length, 1), 0);
  let cursor = 0;
  return parts.map((part, index) => {
    const length = index === parts.length - 1
      ? Math.max(0, durationMs - cursor)
      : Math.round((Math.max(part.length, 1) / totalWeight) * durationMs);
    const caption = { text: part, startMs: cursor, endMs: Math.min(durationMs, cursor + length) };
    cursor += length;
    return caption;
  });
}

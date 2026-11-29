export function splitNarration(text, maxChars = 64) {
  const normalized = String(text || '').replace(/\s+/g, ' ').trim();
  if (!normalized) return [];

  const chunks = [];
  let current = '';
  const tokens = normalized.split(/(?<=[.!?;:,])\s+|\s+/);

  for (const token of tokens) {
    if (!token) continue;
    const candidate = current ? `${current} ${token}` : token;
    if (candidate.length <= maxChars) {
      current = candidate;
      continue;
    }
    if (current) chunks.push(current);
    if (token.length > maxChars) {
      const words = token.split(' ');
      let line = '';
      for (const word of words) {
        const next = line ? `${line} ${word}` : word;
        if (next.length > maxChars && line) {
          chunks.push(line);
          line = word;
        } else {
          line = next;
        }
      }
      current = line;
    } else {
      current = token;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export function buildCaptions(text, durationMs, maxChars = 64) {
  const parts = splitNarration(text, maxChars);
  if (!parts.length) return [];
  const totalWeight = parts.reduce((sum, part) => sum + Math.max(part.length, 1), 0);
  let cursor = 0;
  return parts.map((part, index) => {
    const weight = Math.max(part.length, 1);
    const length = index === parts.length - 1 ? Math.max(0, durationMs - cursor) : Math.round((weight / totalWeight) * durationMs);
    const caption = { text: part, startMs: cursor, endMs: Math.min(durationMs, cursor + length) };
    cursor += length;
    return caption;
  });
}

const KEYWORD_LIMIT = 200;

export function limitQueryInput(text) {
  if (text.length <= KEYWORD_LIMIT) return text;
  const maxUnits = KEYWORD_LIMIT * 2;
  if (text.length <= maxUnits && Array.from(text).length <= KEYWORD_LIMIT) return text;
  return Array.from(text.trimStart().slice(0, maxUnits)).slice(0, KEYWORD_LIMIT).join('');
}

export function normalizeQueryKeyword(value) {
  return limitQueryInput(String(value ?? '')).trim();
}

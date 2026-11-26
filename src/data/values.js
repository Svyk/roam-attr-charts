const NUMBER_RE = /-?\d+(?:[.,]\d+)?/g;
const UNIT_RE = /^[ \t]*(%|°[A-Za-z]?|[A-Za-zµμΩ][A-Za-z0-9°%²³]*(?:\/[A-Za-zµμΩ][A-Za-z0-9°%²³]*)*)/;

export function sliceBeforeSecondAttr(tail) {
  const idx = tail.indexOf("::");
  if (idx === -1) return tail;
  const before = tail.slice(0, idx);
  if (/\[\[[^[\]]*\]\]\s*$/.test(before)) {
    return before.replace(/\[\[[^[\]]*\]\]\s*$/, "");
  }
  const sep = /([—–|;,\n]|\s-\s)(?!.*([—–|;,\n]|\s-\s))/.exec(before);
  if (sep) return before.slice(0, sep.index);
  if (!/\d/.test(before)) return "";
  return before.replace(/\s+\S+\s*$/, "");
}

function stripPageRefs(text) {
  let out = text;
  let prev;
  do {
    prev = out;
    out = out.replace(/#?\[\[[^[\]]*\]\]/g, " ");
  } while (out !== prev);
  return out;
}

export function parseValue(tail, num = 1) {
  if (typeof tail !== "string" || !Number.isInteger(num) || num < 1) return null;
  const cleaned = stripPageRefs(sliceBeforeSecondAttr(tail));
  NUMBER_RE.lastIndex = 0;
  let match = null;
  for (let i = 0; i < num; i += 1) {
    match = NUMBER_RE.exec(cleaned);
    if (!match) return null;
  }
  const value = Number(match[0].replace(",", "."));
  if (!Number.isFinite(value)) return null;
  const after = cleaned.slice(match.index + match[0].length);
  const unitMatch = UNIT_RE.exec(after);
  return { value, unit: unitMatch ? unitMatch[1] : "" };
}

export function localMidnight(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function dailyUidToDate(uid) {
  if (typeof uid !== "string") return null;
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(uid);
  if (!m) return null;
  const month = Number(m[1]);
  const day = Number(m[2]);
  const year = Number(m[3]);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

export function dateKey(date) {
  const y = String(date.getFullYear()).padStart(4, "0");
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function rangeStart(range, now = new Date()) {
  if (!range || range.kind === "all") return null;
  const days = Math.max(1, Math.trunc(range.days));
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1));
}

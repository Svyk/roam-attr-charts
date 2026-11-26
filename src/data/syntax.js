export const MACRO_START_SOURCE = "\\{\\{\\s*(?:\\[\\[plot\\]\\]|plot)\\s*(?::|\\}\\})";
export const RANGE_PRESETS = ["7d", "30d", "90d", "6m", "1y", "all"];

const KINDS = new Set(["spark", "line", "area", "bar", "dots"]);
const RANGE_UNIT_DAYS = { d: 1, w: 7, m: 30, y: 365 };
const MAX_SERIES = 4;

export function findMacros(blockString) {
  if (typeof blockString !== "string") return [];
  const re = new RegExp(MACRO_START_SOURCE, "gi");
  const out = [];
  let m;
  while ((m = re.exec(blockString)) !== null) {
    const start = m.index;
    const afterStart = start + m[0].length;
    if (m[0].endsWith("}}")) {
      out.push({ start, end: afterStart, body: "" });
      continue;
    }
    let i = afterStart;
    let bracketDepth = 0;
    let end = -1;
    while (i < blockString.length) {
      if (blockString.startsWith("[[", i)) {
        bracketDepth += 1;
        i += 2;
      } else if (bracketDepth > 0 && blockString.startsWith("]]", i)) {
        bracketDepth -= 1;
        i += 2;
      } else if (bracketDepth === 0 && blockString.startsWith("}}", i)) {
        end = i + 2;
        break;
      } else {
        i += 1;
      }
    }
    if (end !== -1) {
      out.push({ start, end, body: blockString.slice(afterStart, end - 2).trim() });
      re.lastIndex = end;
    }
  }
  return out;
}

export function findChartMacro(blockString) {
  const first = findMacros(blockString)[0];
  return first ? blockString.slice(first.start, first.end) : null;
}

function parseRangeToken(text) {
  if (typeof text !== "string") return null;
  const lower = text.toLowerCase();
  if (lower === "all") return { kind: "all" };
  const m = /^([1-9]\d*)([dwmy])$/.exec(lower);
  if (!m) return null;
  return { kind: "days", days: Number(m[1]) * RANGE_UNIT_DAYS[m[2]] };
}

const PRESET_DAYS = new Map();
for (const token of RANGE_PRESETS) {
  const parsed = parseRangeToken(token);
  if (parsed?.kind === "days") PRESET_DAYS.set(parsed.days, token);
}

function tokenize(body) {
  const tokens = [];
  let i = 0;
  while (i < body.length) {
    while (i < body.length && /\s/.test(body[i])) i += 1;
    if (i >= body.length) break;
    if (body[i] === ",") {
      tokens.push({ type: "comma", raw: "," });
      i += 1;
      continue;
    }
    if (body.startsWith("[[", i)) {
      const start = i;
      i += 2;
      let depth = 1;
      while (i < body.length && depth > 0) {
        if (body.startsWith("[[", i)) {
          depth += 1;
          i += 2;
        } else if (body.startsWith("]]", i)) {
          depth -= 1;
          i += 2;
        } else {
          i += 1;
        }
      }
      if (depth !== 0) return { error: 'unclosed "[["' };
      const value = body.slice(start + 2, i - 2);
      const hasColon = body.startsWith("::", i);
      if (hasColon) i += 2;
      tokens.push({ type: "ref", value, hasColon, raw: body.slice(start, i) });
      continue;
    }
    const start = i;
    while (i < body.length && !/\s/.test(body[i]) && body[i] !== "," && !body.startsWith("[[", i)) {
      i += 1;
    }
    const raw = body.slice(start, i);
    const hasColon = raw.endsWith("::");
    const value = hasColon ? raw.slice(0, -2) : raw;
    tokens.push({ type: "word", value, hasColon, raw });
  }
  return { tokens };
}

function isOptionStart(tokens, idx) {
  const tok = tokens[idx];
  if (!tok || tok.type !== "word" || tok.hasColon) return false;
  const lower = tok.raw.toLowerCase();
  if (parseRangeToken(lower) || KINDS.has(lower)) return true;
  if (lower === "stats" || lower === "num" || lower === "avg" || lower === "pages" || lower === "scale") {
    return true;
  }
  const next = tokens[idx + 1];
  if (lower === "last" && next?.type === "word" && !next.hasColon && parseRangeToken(next.raw)) {
    return true;
  }
  if (lower === "in" && next?.type === "ref") return true;
  return false;
}

function resolveDefaultRange(rangeDefault) {
  if (rangeDefault && typeof rangeDefault === "object") return rangeDefault;
  return parseRangeToken(rangeDefault ?? "30d") ?? { kind: "days", days: 30 };
}

function resolveDefaultKind(kindDefault) {
  const lower = typeof kindDefault === "string" ? kindDefault.toLowerCase() : "spark";
  return KINDS.has(lower) ? lower : "spark";
}

function parsePositiveInt(tok) {
  if (!tok || tok.type !== "word" || tok.hasColon) return null;
  if (!/^[1-9]\d*$/.test(tok.raw)) return null;
  return Number(tok.raw);
}

function defaultSpec(defaults, attrs = []) {
  return {
    attrs,
    range: resolveDefaultRange(defaults?.range),
    kind: resolveDefaultKind(defaults?.kind),
    num: 1,
    avg: null,
    pages: "daily",
    inPrefix: null,
    stats: false,
    scale: null,
  };
}

export function parseChartMacro(blockString, defaults = { range: "30d", kind: "spark" }) {
  const found = findMacros(blockString)[0];
  if (!found) {
    return { ok: false, error: "missing {{plot: ...}} macro", raw: String(blockString ?? "") };
  }
  const raw = blockString.slice(found.start, found.end);
  const fail = (error) => ({ ok: false, error, raw });

  const { body } = found;
  if (!body) return { ok: true, empty: true, spec: defaultSpec(defaults) };

  const lexed = tokenize(body);
  if (lexed.error) return fail(lexed.error);
  const { tokens } = lexed;

  const attrs = [];
  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i];
    if (tok.type === "comma") return fail("empty attribute name");
    if (tok.type === "ref") {
      const name = tok.value.trim();
      if (!name) return fail("empty attribute name");
      attrs.push(name);
      i += 1;
    } else {
      if (isOptionStart(tokens, i) || /\d/.test(tok.raw)) {
        if (attrs.length === 0) {
          return fail(isOptionStart(tokens, i) ? "missing attribute name" : `unknown option "${tok.raw}"`);
        }
        return fail("empty attribute name");
      }
      const words = [];
      while (i < tokens.length && tokens[i].type === "word") {
        if (words.length > 0 && (isOptionStart(tokens, i) || /\d/.test(tokens[i].raw))) break;
        const w = tokens[i];
        words.push(w.value);
        i += 1;
        if (w.hasColon) break;
      }
      const name = words.join(" ").trim();
      if (!name) return fail("empty attribute name");
      attrs.push(name);
    }

    if (i < tokens.length && tokens[i].type === "comma") {
      i += 1;
      if (i >= tokens.length) return fail("empty attribute name");
      continue;
    }
    break;
  }

  if (attrs.length === 0) return fail("missing attribute name");
  if (attrs.length > MAX_SERIES) return fail(`at most ${MAX_SERIES} series allowed`);

  const spec = defaultSpec(defaults, attrs);

  while (i < tokens.length) {
    const tok = tokens[i];
    if (tok.type !== "word" || tok.hasColon) return fail(`unknown option "${tok.raw}"`);
    const lower = tok.raw.toLowerCase();

    if (lower === "last") {
      const next = tokens[i + 1];
      const range = next?.type === "word" && !next.hasColon ? parseRangeToken(next.raw) : null;
      if (!range) return fail('expected range after "last"');
      spec.range = range;
      i += 2;
      continue;
    }

    const range = parseRangeToken(lower);
    if (range) {
      spec.range = range;
      i += 1;
      continue;
    }

    if (KINDS.has(lower)) {
      spec.kind = lower;
      i += 1;
      continue;
    }

    if (lower === "stats") {
      spec.stats = true;
      i += 1;
      continue;
    }

    if (lower === "num") {
      const n = parsePositiveInt(tokens[i + 1]);
      if (n === null) return fail(`invalid num value "${tokens[i + 1]?.raw ?? ""}"`);
      spec.num = n;
      i += 2;
      continue;
    }

    if (lower === "avg") {
      const n = parsePositiveInt(tokens[i + 1]);
      if (n === null) return fail(`invalid avg value "${tokens[i + 1]?.raw ?? ""}"`);
      spec.avg = n;
      i += 2;
      continue;
    }

    if (lower === "pages") {
      const next = tokens[i + 1];
      const val = next?.type === "word" && !next.hasColon ? next.raw.toLowerCase() : null;
      if (val !== "daily" && val !== "all") {
        return fail(`invalid pages option "${next?.raw ?? ""}"`);
      }
      spec.pages = val;
      i += 2;
      continue;
    }

    if (lower === "in") {
      const next = tokens[i + 1];
      if (!next || next.type !== "ref" || next.hasColon || !next.value) {
        return fail('expected [[Prefix]] after "in"');
      }
      spec.inPrefix = next.value;
      i += 2;
      continue;
    }

    if (lower === "scale") {
      const next = tokens[i + 1];
      const val = next?.type === "word" && !next.hasColon ? next.raw.toLowerCase() : null;
      if (val !== "own" && val !== "shared") {
        return fail(`invalid scale option "${next?.raw ?? ""}"`);
      }
      spec.scale = val;
      i += 2;
      continue;
    }

    return fail(`unknown option "${tok.raw}"`);
  }

  if (spec.inPrefix !== null) spec.pages = "all";
  return { ok: true, spec };
}

function canWriteBare(name) {
  if (!name || typeof name !== "string") return false;
  const parsed = parseChartMacro(`{{plot: ${name} 30d spark}}`);
  if (!parsed.ok || parsed.empty) return false;
  const s = parsed.spec;
  return (
    s.attrs.length === 1 &&
    s.attrs[0] === name &&
    s.range.kind === "days" &&
    s.range.days === 30 &&
    s.kind === "spark" &&
    s.num === 1 &&
    s.avg === null &&
    s.pages === "daily" &&
    s.inPrefix === null &&
    s.stats === false &&
    s.scale === null
  );
}

function formatAttr(name) {
  return canWriteBare(name) ? name : `[[${name}]]`;
}

function serializeRange(range) {
  const r = resolveDefaultRange(range);
  if (r.kind === "all") return "all";
  return PRESET_DAYS.get(r.days) ?? `${r.days}d`;
}

export function serializeSpec(spec) {
  const parts = [];
  if (Array.isArray(spec.attrs) && spec.attrs.length > 0) {
    parts.push(spec.attrs.map(formatAttr).join(", "));
  }
  parts.push(serializeRange(spec.range));
  parts.push(resolveDefaultKind(spec.kind));
  if (spec.num > 1) parts.push(`num ${spec.num}`);
  if (spec.avg != null && spec.avg > 0) parts.push(`avg ${spec.avg}`);
  if (spec.inPrefix) {
    parts.push(`in [[${spec.inPrefix}]]`);
  } else if (spec.pages === "all") {
    parts.push("pages all");
  }
  if (spec.stats) parts.push("stats");
  if (spec.scale === "own" || spec.scale === "shared") parts.push(`scale ${spec.scale}`);
  return parts.join(" ");
}

export function replaceMacro(blockString, index, body) {
  if (typeof blockString !== "string" || !Number.isInteger(index) || index < 0) return null;
  const target = findMacros(blockString)[index];
  if (!target) return null;
  const trimmed = String(body ?? "").trim();
  const replacement = trimmed ? `{{plot: ${trimmed}}}` : "{{plot}}";
  return blockString.slice(0, target.start) + replacement + blockString.slice(target.end);
}

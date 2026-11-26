const LIGHT = {
  dark: false,
  accent: ["#1b9e77", "#d95f02", "#7570b3", "#e7298a"],
  grid: "rgba(128, 128, 128, 0.28)",
  muted: "rgba(100, 100, 100, 0.85)",
};
const DARK = {
  dark: true,
  accent: ["#66c2a5", "#fc8d62", "#8da0cb", "#e78ac3"],
  grid: "rgba(160, 160, 160, 0.30)",
  muted: "rgba(180, 180, 180, 0.85)",
};

function parseColor(value) {
  const m = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?/i.exec(value || "");
  if (!m) return null;
  let a = m[4] === undefined ? 1 : parseFloat(m[4]);
  if (m[4] && m[4].endsWith("%")) a /= 100;
  return { r: +m[1], g: +m[2], b: +m[3], a };
}

const has = (el, cls) => !!(el && el.classList && el.classList.contains(cls));

export function resolveTheme(element) {
  const doc = (element && element.ownerDocument) || globalThis.document;
  const html = doc && doc.documentElement;
  const body = doc && doc.body;
  if (has(html, "bp3-dark") || has(body, "rm-dark-theme") || (has(body, "roam-body") && has(body, "dark")) || has(body, "bt-theme-dark")) {
    return { ...DARK, accent: [...DARK.accent] };
  }
  const view = (doc && doc.defaultView) || globalThis;
  for (let el = element; el; el = el.parentElement) {
    let c = null;
    try {
      c = parseColor(view.getComputedStyle(el).backgroundColor);
    } catch {
      c = null;
    }
    if (c && c.a > 0) {
      const lum = (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) / 255;
      return lum < 0.5 ? { ...DARK, accent: [...DARK.accent] } : { ...LIGHT, accent: [...LIGHT.accent] };
    }
  }
  return { ...LIGHT, accent: [...LIGHT.accent] };
}

import { createPopover } from "./popover.js";
import { niceTicks, xScale, nearestIndex, trailingMean, stats, segmentsByGap, decimals } from "./scale.js";

const SVG = "http://www.w3.org/2000/svg";
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MAX_DOTS = 60;
const H = 160;
const SPARK_W = 120;
const SPARK_H = 24;

const fmt = (v) => String(+Number(v).toFixed(2));
const fixed = (v, p) => Number(v).toFixed(p);
const prec = (s) => decimals(s.points.map((p) => p.value));
const withUnit = (v, u, p) => (p === undefined ? fmt(v) : fixed(v, p)) + (u === "%" ? "%" : u ? ` ${u}` : "");
const shortDate = (t) => {
  const d = new Date(t);
  return `${MON[d.getMonth()]} ${d.getDate()}`;
};
const longDate = (t) => `${shortDate(t)}, ${new Date(t).getFullYear()}`;
const NOTE_MAX = 80;
const STOPPED = ["mousedown", "mouseup", "pointerdown", "pointerup", "dblclick"];
const ICONS = {
  edit: "M2.5 13.5l.5-3 7-7 2.5 2.5-7 7zM9 5l2.5 2.5",
  text: "M3 4h10M8 4v9",
  refresh: "M13 8a5 5 0 11-1.6-3.7M13 2.5V5h-2.5",
};
const cut = (t) => (t.length > NOTE_MAX ? `${t.slice(0, NOTE_MAX - 1)}…` : t);
const rangeLabel = (spec) => (spec && spec.range && spec.range.kind === "days" ? ` in last ${spec.range.days}d` : "");

export function renderChart(container, model, spec, { theme, onOpen, onEdit, onEditText, onRefresh, onComment, comments } = {}) {
  const doc = container.ownerDocument || globalThis.document;
  const root = doc.createElement("div");
  const hidden = new Set();
  let current = model;
  let width = 0;
  let geo = null;
  let hover = null;
  let observer = null;
  let loggedError = false;
  let destroyed = false;
  let notes = comments || new Map();
  let pinned = null;
  let toolsEl = null;
  const spark = spec.kind === "spark";

  const svgEl = (name, attrs = {}, kids = []) => {
    const n = doc.createElementNS(SVG, name);
    for (const k in attrs) n.setAttribute(k, String(attrs[k]));
    for (const c of kids) n.appendChild(c);
    return n;
  };
  const htmlEl = (cls, text) => {
    const n = doc.createElement("div");
    n.setAttribute("class", cls);
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const titled = (n, text) => {
    const t = doc.createElementNS(SVG, "title");
    t.textContent = text;
    n.appendChild(t);
    return n;
  };
  const repliesOf = (uid) => (notes && notes.get && notes.get(uid)) || [];
  const clear = () => {
    const keep = pop.node();
    const doomed = [];
    for (let n = root.firstChild; n; n = n.nextSibling) if (n !== keep) doomed.push(n);
    doomed.forEach((n) => root.removeChild(n));
    toolsEl = null;
  };
  const resetCross = () => {
    if (geo) geo.cross.setAttribute("visibility", "hidden");
  };
  const pop = createPopover(root, {
    onOpen,
    onComment,
    onClose: () => {
      pinned = null;
      resetCross();
    },
  });

  function toolButton(act, label, cls) {
    const b = doc.createElement("button");
    b.setAttribute("type", "button");
    b.setAttribute("class", `rac-tool ${cls || ""}`.trim());
    b.setAttribute("data-rac-act", act);
    b.setAttribute("title", label);
    b.setAttribute("aria-label", label);
    const icon = svgEl("svg", { class: "rac-icon", width: 14, height: 14, viewBox: "0 0 16 16", "aria-hidden": "true" }, [
      svgEl("path", { d: ICONS[act === "edit" ? "edit" : act === "text" ? "text" : "refresh"], fill: "none", stroke: "currentColor", "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round" }),
    ]);
    b.appendChild(icon);
    return b;
  }

  function tools() {
    if (spark || toolsEl || !(onEdit || onEditText || onRefresh)) return;
    toolsEl = htmlEl("rac-tools");
    if (onEdit) toolsEl.appendChild(toolButton("edit", "Edit chart"));
    if (onEditText) toolsEl.appendChild(toolButton("text", "Edit text"));
    if (onRefresh) toolsEl.appendChild(toolButton("refresh", "Refresh"));
    root.appendChild(toolsEl);
  }

  function applyTheme() {
    root.setAttribute("class", `rac-root${spark ? " rac-spark" : ""}${theme && theme.dark ? " rac-dark" : ""}`);
    if (theme && root.style && root.style.setProperty) {
      (theme.accent || []).forEach((c, i) => root.style.setProperty(`--rac-c${i + 1}`, c));
      if (theme.grid) root.style.setProperty("--rac-grid", theme.grid);
      if (theme.muted) root.style.setProperty("--rac-muted", theme.muted);
    }
  }

  function frame(w, h, cls) {
    return svgEl("svg", { class: `rac-svg ${cls || ""}`.trim(), width: w, height: h, viewBox: `0 0 ${w} ${h}` });
  }

  function textState(text, title) {
    const n = htmlEl("rac-state", text);
    if (title) n.setAttribute("title", title);
    root.appendChild(n);
  }

  function skippedNote(series) {
    const rows = series.flatMap((s) => s.skipped || []);
    if (!rows.length) return;
    const n = htmlEl("rac-skipped", `${rows.length} skipped`);
    n.setAttribute("title", rows.map((r) => r.raw).join("\n"));
    root.appendChild(n);
  }

  function showError(err) {
    pop.close();
    clear();
    geo = null;
    const msg = err && err.message ? err.message : String(err);
    if (!loggedError) {
      loggedError = true;
      try {
        console.error("[attr-charts]", err);
      } catch {}
    }
    textState("plot: error", msg);
    tools();
  }

  function pathFor(pts, X, Y) {
    return pts.map((p, i) => `${i ? "L" : "M"}${X(p.t).toFixed(1)} ${Y(p.value).toFixed(1)}`).join("");
  }

  function pathSegments(pts, X, Y) {
    return segmentsByGap(pts).map((seg) => pathFor(seg, X, Y)).join("");
  }

  function drawChart(vis, all) {
    const own = (spec.scale || (new Set(vis.map((s) => s.unit)).size > 1 ? "own" : "shared")) === "own" && vis.length > 1;
    const sideRight = own && vis.length > 1 ? 36 : 0;
    const padL = spark ? 1 : 40;
    const padR = spark ? 1 : 8 + sideRight;
    const padT = spark ? 2 : 16;
    const padB = spark ? 2 : 20;
    const W = spark ? SPARK_W : Math.max(120, width || container.clientWidth || 320);
    const Ht = spark ? SPARK_H : H;
    const x0 = padL;
    const x1 = W - padR;
    const top = padT;
    const bottom = Ht - padB;
    const allPts = vis.flatMap((s) => s.points);
    const t0 = current.start ? current.start.getTime() : Math.min(...allPts.map((p) => p.t));
    const t1 = current.end ? current.end.getTime() : Math.max(...allPts.map((p) => p.t));
    const X = (t) => xScale(t, t0, t1, x0, x1);
    const svg = frame(W, Ht);
    const grid = [];
    const labels = [];
    const ys = vis.map((s) => {
      const vals = s.points.map((p) => p.value);
      let lo = Math.min(...vals);
      let hi = Math.max(...vals);
      if (spec.kind === "bar") lo = Math.min(lo, 0);
      if (own || spark) {
        const flat = hi === lo;
        return { lo, hi, Y: (v) => (flat ? (top + bottom) / 2 : bottom - ((v - lo) / (hi - lo)) * (bottom - top)) };
      }
      return { lo, hi, Y: null };
    });
    if (!own) {
      const lo = Math.min(...ys.map((y) => y.lo));
      const hi = Math.max(...ys.map((y) => y.hi));
      if (spark) {
        const flat = hi === lo;
        const Y = (v) => (flat ? (top + bottom) / 2 : bottom - ((v - lo) / (hi - lo)) * (bottom - top));
        ys.forEach((y) => (y.Y = Y));
      } else {
        const t = niceTicks(lo, hi, 3);
        const Y = (v) => bottom - ((v - t.lo) / (t.hi - t.lo)) * (bottom - top);
        ys.forEach((y) => (y.Y = Y));
        for (const v of t.ticks) {
          const y = Y(v);
          grid.push(svgEl("line", { class: "rac-grid", x1: x0, x2: x1, y1: y, y2: y }));
          const n = svgEl("text", { class: "rac-axis", x: x0 - 4, y: y + 3, "text-anchor": "end" });
          n.textContent = fmt(v);
          labels.push(n);
        }
      }
    } else if (!spark) {
      vis.forEach((s, i) => {
        const right = i % 2 === 1;
        const row = i >> 1;
        const idx = all.indexOf(s);
        const mk = (v, y) => {
          const n = svgEl("text", { class: `rac-axis rac-s${idx}`, x: right ? x1 + 4 : x0 - 4, y, "text-anchor": right ? "start" : "end" });
          n.textContent = fmt(v);
          return n;
        };
        labels.push(mk(ys[i].hi, top + 8 + row * 11), mk(ys[i].lo, bottom - row * 11));
      });
      grid.push(svgEl("line", { class: "rac-grid", x1: x0, x2: x1, y1: bottom, y2: bottom }));
    }
    grid.forEach((n) => svg.appendChild(n));
    const marks = [];
    const nBar = vis.length;
    const spanDays = Math.max(1, Math.round((t1 - t0) / 86400000) + 1);
    const bw = Math.max(1, Math.min(14, ((x1 - x0) / spanDays) * 0.8 / nBar));
    vis.forEach((s, i) => {
      const idx = all.indexOf(s);
      const cls = `rac-s${idx}`;
      const { Y } = ys[i];
      const pts = s.points;
      const pr = prec(s);
      const avg = spec.avg ? trailingMean(pts, spec.avg) : [];
      const mute = avg.length ? " rac-muted" : "";
      const kind = spark ? "line" : spec.kind;
      const barBase = own ? bottom : Y(Math.max(ys[i].lo, 0));
      const segs = kind === "line" || kind === "area" ? segmentsByGap(pts) : [];
      if (kind === "area") {
        const base = bottom;
        const d = segs
          .filter((seg) => seg.length > 1)
          .map((seg) => `${pathFor(seg, X, Y)}L${X(seg[seg.length - 1].t).toFixed(1)} ${base.toFixed(1)}L${X(seg[0].t).toFixed(1)} ${base.toFixed(1)}Z`)
          .join("");
        marks.push(svgEl("path", { class: `rac-area ${cls}${mute}`, d }));
      }
      if (kind === "line" || kind === "area") {
        marks.push(svgEl("path", { class: `rac-line ${cls}${mute}`, d: segs.map((seg) => pathFor(seg, X, Y)).join("") }));
        if (!spark && pts.length <= MAX_DOTS) {
          for (const p of pts) marks.push(titled(svgEl("circle", { class: `rac-dot ${cls}${mute}`, cx: X(p.t), cy: Y(p.value), r: 2.5 }), `${longDate(p.t)} · ${withUnit(p.value, s.unit, pr)}`));
        } else {
          for (const seg of segs) {
            if (seg.length !== 1) continue;
            const p = seg[0];
            marks.push(titled(svgEl("circle", { class: `rac-dot ${cls}${mute}`, cx: X(p.t), cy: Y(p.value), r: spark ? 1.5 : 2.5 }), `${longDate(p.t)} · ${withUnit(p.value, s.unit, pr)}`));
          }
        }
      } else if (kind === "bar") {
        for (const p of pts) {
          const y = Y(p.value);
          marks.push(titled(svgEl("rect", { class: `rac-bar ${cls}${mute}`, x: X(p.t) - (bw * nBar) / 2 + i * bw, y: Math.min(y, barBase), width: bw, height: Math.max(1, Math.abs(barBase - y)) }), `${longDate(p.t)} · ${withUnit(p.value, s.unit, pr)}`));
        }
      } else if (kind === "dots") {
        for (const p of pts) marks.push(titled(svgEl("circle", { class: `rac-dot ${cls}${mute}`, cx: X(p.t), cy: Y(p.value), r: 3 }), `${longDate(p.t)} · ${withUnit(p.value, s.unit, pr)}`));
      }
      if (avg.length) marks.push(svgEl("path", { class: `rac-avg ${cls}`, d: pathSegments(avg, X, Y) }));
      if (!spark) {
        for (const p of pts) {
          if (!repliesOf(p.uid).length) continue;
          marks.push(
            kind === "bar"
              ? svgEl("circle", { class: `rac-note ${cls}`, cx: X(p.t) - (bw * nBar) / 2 + i * bw + bw / 2, cy: Math.min(Y(p.value), barBase) - 6, r: 3 })
              : svgEl("circle", { class: `rac-note ${cls}`, cx: X(p.t), cy: Y(p.value), r: 5 }),
          );
        }
      }
      if (spark) {
        for (const p of pts) marks.push(titled(svgEl("circle", { class: "rac-pt", cx: X(p.t), cy: Y(p.value), r: 2.5 }), `${longDate(p.t)} · ${withUnit(p.value, s.unit, pr)}`));
      }
    });
    marks.forEach((n) => svg.appendChild(n));
    labels.forEach((n) => svg.appendChild(n));
    const lastText = vis.map((s) => withUnit(s.points[s.points.length - 1].value, s.unit, prec(s))).join(" · ");
    if (!spark) {
      const a = svgEl("text", { class: "rac-label", x: x0, y: Ht - 6, "text-anchor": "start" });
      a.textContent = shortDate(t0);
      const b = svgEl("text", { class: "rac-label", x: x1, y: Ht - 6, "text-anchor": "end" });
      b.textContent = shortDate(t1);
      const l = svgEl("text", { class: "rac-last", x: x1, y: 11, "text-anchor": "end" });
      l.textContent = lastText;
      const cross = svgEl("line", { class: "rac-cross", x1: 0, x2: 0, y1: top, y2: bottom, visibility: "hidden" });
      [a, b, l, cross].forEach((n) => svg.appendChild(n));
      geo = { svg, cross, X, ys, vis, x0, x1, top, bottom, t0, t1, W, Ht };
    } else {
      geo = null;
    }
    root.appendChild(svg);
    if (spark) {
      const l = doc.createElement("span");
      l.setAttribute("class", "rac-last");
      l.textContent = lastText;
      root.appendChild(l);
      if (onEdit) root.appendChild(toolButton("edit", "Edit chart", "rac-tool-spark"));
    }
    if (!spark) {
      const ro = htmlEl("rac-readout");
      geo.line = htmlEl("rac-readout-line", "");
      geo.note = htmlEl("rac-readout-note", "");
      geo.note.style.display = "none";
      ro.appendChild(geo.line);
      ro.appendChild(geo.note);
      ro.style.display = "none";
      root.appendChild(ro);
      geo.readout = ro;
    }
  }

  function legend(all) {
    const lg = htmlEl("rac-legend");
    all.forEach((s, i) => {
      if (s.missingPage) return;
      const item = htmlEl(`rac-leg${hidden.has(i) ? " rac-off" : ""}`);
      item.setAttribute("data-rac-series", String(i));
      const sw = doc.createElement("span");
      sw.setAttribute("class", `rac-swatch rac-sw${i}`);
      item.appendChild(sw);
      const nm = doc.createElement("span");
      nm.setAttribute("data-rac-series", String(i));
      nm.textContent = s.name;
      item.appendChild(nm);
      lg.appendChild(item);
    });
    root.appendChild(lg);
  }

  function statsLine(vis, all) {
    const row = htmlEl("rac-stats");
    for (const s of vis) {
      const st = stats(s.points);
      const sp = doc.createElement("span");
      sp.setAttribute("class", `rac-stat rac-s${all.indexOf(s)}`);
      const p = prec(s);
      sp.textContent = `${s.name} min ${fixed(st.min, p)} · avg ${fixed(st.avg, Math.max(p, 1))} · max ${fixed(st.max, p)} · n ${st.n}`;
      row.appendChild(sp);
    }
    root.appendChild(row);
  }

  function draw() {
    if (destroyed) return;
    try {
      clear();
      geo = null;
      hover = null;
      applyTheme();
      if (!current) {
        const f = frame(spark ? SPARK_W : Math.max(120, width || container.clientWidth || 320), spark ? SPARK_H : H, "rac-loading");
        root.appendChild(f);
        pop.close();
        return;
      }
      if (current.error) return showError(current.error);
      const all = current.series || [];
      const real = all.filter((s) => !s.missingPage);
      const names = all.map((s) => s.name).join(", ");
      const missing = all.filter((s) => s.missingPage);
      if (!real.length) {
        textState(missing.map((s) => `plot: no page [[${s.name}]]`).join(" · ") || `${names} · no values${rangeLabel(spec)}`);
        tools();
        return pop.close();
      }
      const vis = real.filter((s) => !hidden.has(all.indexOf(s)) && s.points.length);
      const total = real.reduce((n, s) => n + s.points.length, 0);
      if (!total) {
        textState(`${real.map((s) => s.name).join(", ")} · no values${rangeLabel(spec)}`);
      } else if (Math.max(...real.map((s) => s.points.length)) < 2) {
        textState(
          real
            .filter((s) => s.points.length)
            .map((s) => `${s.name} ${withUnit(s.points[0].value, s.unit)} (${shortDate(s.points[0].t)})`)
            .join(" · "),
        );
      } else {
        if (vis.length) drawChart(vis, all);
        else root.appendChild(frame(spark ? SPARK_W : Math.max(120, width || container.clientWidth || 320), spark ? SPARK_H : H));
        if (!spark && real.length > 1) legend(all);
        if (spec.stats && vis.length) statsLine(vis, all);
      }
      missing.forEach((s) => textState(`plot: no page [[${s.name}]]`));
      skippedNote(real);
      tools();
      syncPop();
    } catch (err) {
      showError(err);
    }
  }

  function localX(ev) {
    const r = geo.svg.getBoundingClientRect();
    return ev.clientX - r.left;
  }

  function snap(x) {
    const t = geo.t0 + ((x - geo.x0) / (geo.x1 - geo.x0 || 1)) * (geo.t1 - geo.t0);
    let best = null;
    for (const s of geo.vis) {
      const i = nearestIndex(s.points, t);
      if (i >= 0 && (!best || Math.abs(s.points[i].t - t) < Math.abs(best - t))) best = s.points[i].t;
    }
    return best;
  }

  function rowsAt(t) {
    const rows = [];
    geo.vis.forEach((s) => {
      const i = nearestIndex(s.points, t);
      if (i >= 0 && s.points[i].t === t) rows.push({ s, p: s.points[i] });
    });
    return rows;
  }

  function placeCross(x) {
    geo.cross.setAttribute("x1", String(x));
    geo.cross.setAttribute("x2", String(x));
    geo.cross.setAttribute("visibility", "visible");
  }

  function moveHover(ev) {
    if (!geo) return;
    const box = pop.node();
    for (let n = ev.target; box && n && n !== root; n = n.parentNode) {
      if (n === box) return leaveHover();
    }
    const t = snap(localX(ev));
    if (t === null) return;
    const rows = rowsAt(t);
    hover = rows;
    const x = geo.X(t);
    placeCross(x);
    geo.line.textContent = [shortDate(t), ...rows.map((r) => `${r.s.name} ${withUnit(r.p.value, r.s.unit, prec(r.s))}`)].join(" · ");
    const newest = rows.flatMap((r) => repliesOf(r.p.uid)).reduce((a, b) => (a && (a.time || 0) > (b.time || 0) ? a : b), null);
    geo.note.textContent = newest ? cut(newest.text) : "";
    geo.note.style.display = newest ? "block" : "none";
    geo.readout.style.display = "block";
    const reserve = (geo.readout.offsetWidth || 140) + (toolsEl ? 96 : 0);
    geo.readout.style.left = `${Math.max(0, Math.min(x + 8, geo.W - reserve))}px`;
  }

  function leaveHover() {
    if (!geo) return;
    hover = null;
    if (pinned === null) resetCross();
    else placeCross(geo.X(pinned));
    geo.readout.style.display = "none";
  }

  function syncPop() {
    if (pinned === null) return;
    const rows = geo ? rowsAt(pinned) : [];
    if (!rows.length) return pop.close();
    const x = geo.X(pinned);
    placeCross(x);
    const w = Math.min(260, geo.W - 8);
    const left = x + 10 + w <= geo.W ? x + 10 : x - 10 - w;
    pop.show({
      date: longDate(pinned),
      left: Math.max(0, Math.min(left, geo.W - w)),
      top: geo.top,
      width: w,
      rows: rows.map((r) => ({
        key: current.series.indexOf(r.s),
        name: r.s.name,
        value: withUnit(r.p.value, r.s.unit, prec(r.s)),
        uid: r.p.uid,
        replies: repliesOf(r.p.uid).map((c) => c.text),
      })),
    });
  }

  function actionOf(el) {
    for (; el && el !== root; el = el.parentNode) {
      const v = el.getAttribute && el.getAttribute("data-rac-act");
      if (v) return v;
    }
    return null;
  }

  function onClick(ev) {
    ev.stopPropagation();
    try {
      const act = actionOf(ev.target);
      if (act) {
        const fn = { edit: onEdit, text: onEditText, refresh: onRefresh }[act];
        if (fn) fn();
        return;
      }
      if (spark) return;
      for (let el = ev.target; el && el !== root; el = el.parentNode) {
        const id = el.getAttribute && el.getAttribute("data-rac-series");
        if (id !== null && id !== undefined && id !== "") {
          const i = Number(id);
          if (hidden.has(i)) hidden.delete(i);
          else hidden.add(i);
          draw();
          return;
        }
      }
      if (!geo) return;
      const r = geo.svg.getBoundingClientRect();
      const x = ev.clientX - r.left;
      const y = ev.clientY - r.top;
      if (x < geo.x0 || x > geo.x1 || y < geo.top || y > geo.bottom) return pop.close();
      const t = snap(x);
      if (t === null) return;
      pinned = t;
      syncPop();
    } catch (err) {
      showError(err);
    }
  }

  const stop = (ev) => ev.stopPropagation();

  applyTheme();
  container.appendChild(root);
  width = container.clientWidth || 0;
  STOPPED.forEach((t) => root.addEventListener(t, stop));
  root.addEventListener("click", onClick);
  if (!spark) {
    root.addEventListener("pointermove", moveHover, { passive: true });
    root.addEventListener("pointerleave", leaveHover, { passive: true });
  }
  draw();
  if (typeof ResizeObserver !== "undefined" && !spark) {
    observer = new ResizeObserver(() => {
      const w = container.clientWidth || 0;
      if (w && w !== width) {
        width = w;
        draw();
      }
    });
    observer.observe(container);
  }

  return {
    update(next) {
      if (destroyed) return;
      current = next;
      width = container.clientWidth || width;
      draw();
    },
    setComments(map) {
      if (destroyed) return;
      notes = map || new Map();
      draw();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (observer) observer.disconnect();
      pop.destroy();
      root.removeEventListener("pointermove", moveHover);
      root.removeEventListener("pointerleave", leaveHover);
      root.removeEventListener("click", onClick);
      STOPPED.forEach((t) => root.removeEventListener(t, stop));
      if (root.parentNode) root.parentNode.removeChild(root);
      clear();
    },
  };
}

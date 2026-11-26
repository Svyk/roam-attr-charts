const MAX_ATTRS = 4;
const MAX_LIST = 8;
const DEBOUNCE_MS = 150;
const STOPPED = [
  "mousedown", "mouseup", "pointerdown", "pointerup", "click", "dblclick",
  "keydown", "keyup", "keypress", "beforeinput", "input", "paste", "copy", "cut",
];
const PRESETS = [["7d", 7], ["30d", 30], ["90d", 90], ["6m", 180], ["1y", 365]];
const KINDS = [["spark", "Spark"], ["line", "Line"], ["area", "Area"], ["bar", "Bar"], ["dots", "Dots"]];
const PAGES = [["daily", "Daily pages"], ["all", "All pages"]];
const SCALES = [["", "Auto"], ["shared", "Shared"], ["own", "Own"]];
const AVGS = [["", "Off"], ["7", "7"], ["14", "14"], ["30", "30"]];

const ordinal = (n) => ({ 1: "1st", 2: "2nd", 3: "3rd" })[n] || `${n}th`;
const NUMS = [1, 2, 3].map((n) => [String(n), ordinal(n)]);

export function renderBuilder(container, opts) {
  const { theme, listAttrs, loadPreview, renderPreview, serialize, onDone, onCancel } = opts;
  const doc = container.ownerDocument;
  const bound = [];
  let spec = { ...opts.spec, attrs: [...opts.spec.attrs] };
  let destroyed = false;
  let timer = null;
  let token = 0;
  let preview = null;
  let pending = false;
  let query = "";
  let open = false;
  let highlight = 0;
  let loadState = "idle";
  let known = [];

  const el = (tag, cls, text) => {
    const n = doc.createElement(tag);
    if (cls) n.setAttribute("class", cls);
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const on = (n, type, fn) => {
    n.addEventListener(type, fn);
    bound.push([n, type, fn]);
  };
  const clear = (n) => { while (n.firstChild) n.removeChild(n.firstChild); };
  const button = (cls, text, fn) => {
    const b = el("button", cls, text);
    b.setAttribute("type", "button");
    on(b, "click", (e) => {
      e.stopPropagation();
      fn(e);
    });
    return b;
  };
  const row = (labelText, control, forId) => {
    const r = el("div", "rac-b-row");
    const l = el("label", "rac-b-label", labelText);
    if (forId) l.setAttribute("for", forId);
    r.appendChild(l);
    const c = el("div", "rac-b-control");
    c.appendChild(control);
    r.appendChild(c);
    return { row: r, label: l };
  };
  const set = (patch) => {
    spec = { ...spec, ...patch };
    sync();
    schedulePreview();
  };

  const root = el("div", theme && theme.dark ? "rac-builder rac-dark" : "rac-builder");
  if (theme && root.style && root.style.setProperty) {
    if (theme.accent) root.style.setProperty("--rac-c1", theme.accent[0]);
    if (theme.grid) root.style.setProperty("--rac-grid", theme.grid);
    if (theme.muted) root.style.setProperty("--rac-muted", theme.muted);
  }
  for (const type of STOPPED) on(root, type, (e) => e.stopPropagation());

  const chips = el("span", "rac-b-chips");
  const input = el("input", "rac-b-input");
  input.setAttribute("type", "text");
  input.setAttribute("id", "rac-b-attr");
  input.setAttribute("placeholder", "Attribute name");
  input.setAttribute("autocomplete", "off");
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-expanded", "false");
  input.value = "";
  const list = el("div", "rac-b-list");
  list.setAttribute("role", "listbox");
  list.hidden = true;
  const plotBox = el("div", "rac-b-plot");
  plotBox.appendChild(chips);
  plotBox.appendChild(input);
  plotBox.appendChild(list);
  root.appendChild(row("Plot", plotBox, "rac-b-attr").row);

  const segment = (label, defs, onPick) => {
    const g = el("div", "rac-b-seg");
    g.setAttribute("role", "group");
    g.setAttribute("aria-label", label);
    const buttons = defs.map(([key, text]) => {
      const b = button("rac-b-segbtn", text, () => onPick(key));
      g.appendChild(b);
      return [key, b];
    });
    return { group: g, buttons };
  };
  const mark = (b, on_) => {
    b.setAttribute("aria-pressed", on_ ? "true" : "false");
    if (on_) b.classList.add("rac-on");
    else b.classList.remove("rac-on");
  };

  const rangeDefs = [...PRESETS.map(([t, d]) => [`d${d}`, t]), ["all", "All"]];
  const rangeSeg = segment("Range", rangeDefs, (key) =>
    set({ range: key === "all" ? { kind: "all" } : { kind: "days", days: Number(key.slice(1)) } }));
  const allBtn = rangeSeg.buttons[rangeSeg.buttons.length - 1][1];
  let extraBtn = null;
  root.appendChild(row("Range", rangeSeg.group).row);

  const kindSeg = segment("Type", KINDS, (kind) => set({ kind }));
  root.appendChild(row("Type", kindSeg.group).row);

  const select = (id, defs, onPick) => {
    const s = el("select", "rac-b-select");
    s.setAttribute("id", id);
    on(s, "change", () => onPick(s.value));
    s._defs = defs;
    return s;
  };
  const fill = (s, value) => {
    clear(s);
    const defs = s._defs.some(([v]) => v === value) ? s._defs : [...s._defs, [value, value]];
    for (const [v, t] of defs) {
      const o = el("option", "", t);
      o.setAttribute("value", v);
      s.appendChild(o);
    }
    s.value = value;
  };
  const field = (id, text, ctl) => {
    const w = el("span", "rac-b-opt");
    const l = el("label", "rac-b-optlabel", text);
    l.setAttribute("for", id);
    w.appendChild(l);
    w.appendChild(ctl);
    return w;
  };

  const avgSel = select("rac-b-avg", AVGS, (v) => set({ avg: v === "" ? null : Number(v) }));
  const numSel = select("rac-b-num", NUMS, (v) => set({ num: Number(v) }));
  const pagesSel = select("rac-b-pages", PAGES, (pages) => set({ pages }));
  const scaleSel = select("rac-b-scale", SCALES, (v) => set({ scale: v === "" ? null : v }));
  const stats = el("input", "rac-b-stats");
  stats.setAttribute("type", "checkbox");
  stats.setAttribute("id", "rac-b-stats");
  on(stats, "change", () => set({ stats: !!stats.checked }));
  const scaleWrap = field("rac-b-scale", "Scale", scaleSel);
  const opts_ = el("div", "rac-b-opts");
  opts_.appendChild(field("rac-b-avg", "Average", avgSel));
  opts_.appendChild(field("rac-b-stats", "Stats", stats));
  opts_.appendChild(field("rac-b-num", "Number", numSel));
  opts_.appendChild(field("rac-b-pages", "Pages", pagesSel));
  opts_.appendChild(scaleWrap);
  root.appendChild(row("Options", opts_).row);

  const hint = el("div", "rac-b-hint", "Pick an attribute to plot");
  const chartHost = el("div", "rac-b-chart");
  const previewBox = el("div", "rac-b-preview");
  previewBox.appendChild(hint);
  previewBox.appendChild(chartHost);
  root.appendChild(row("Preview", previewBox).row);

  const macro = el("code", "rac-b-macro");
  const error = el("div", "rac-b-error");
  error.setAttribute("role", "alert");
  error.hidden = true;
  const done = button("rac-b-done", "Done", submit);
  const cancel = button("rac-b-cancel", "Cancel", () => onCancel && onCancel());
  const buttons = el("span", "rac-b-buttons");
  buttons.appendChild(done);
  buttons.appendChild(cancel);
  const footer = el("div", "rac-b-footer");
  footer.appendChild(macro);
  footer.appendChild(buttons);
  root.appendChild(footer);
  root.appendChild(error);

  function matches() {
    const q = query.trim().toLowerCase();
    return known
      .filter((a) => !spec.attrs.includes(a.name) && a.name.toLowerCase().includes(q))
      .slice(0, MAX_LIST);
  }

  function addAttr(name) {
    const n = String(name).trim();
    if (!n || spec.attrs.includes(n) || spec.attrs.length >= MAX_ATTRS) return;
    query = "";
    input.value = "";
    highlight = 0;
    open = false;
    set({ attrs: [...spec.attrs, n] });
  }

  function drawChips() {
    clear(chips);
    for (const name of spec.attrs) {
      const c = el("span", "rac-b-chip");
      c.appendChild(el("span", "rac-b-chiptext", name));
      const x = button("rac-b-chipx", "×", () => set({ attrs: spec.attrs.filter((a) => a !== name) }));
      x.setAttribute("aria-label", `Remove ${name}`);
      c.appendChild(x);
      chips.appendChild(c);
    }
  }

  function drawList() {
    clear(list);
    let shown = false;
    if (open && spec.attrs.length < MAX_ATTRS) {
      if (loadState === "loading") {
        list.appendChild(el("div", "rac-b-note", "Loading attributes…"));
        shown = true;
      } else {
        if (loadState === "error") {
          list.appendChild(el("div", "rac-b-note", "Could not list attributes"));
          shown = true;
        }
        const items = loadState === "done" ? matches() : [];
        if (highlight >= items.length) highlight = Math.max(0, items.length - 1);
        items.forEach((a, i) => {
          const o = el("div", i === highlight ? "rac-b-item rac-hl" : "rac-b-item");
          o.setAttribute("role", "option");
          o.setAttribute("aria-selected", i === highlight ? "true" : "false");
          o.appendChild(el("span", "rac-b-itemname", a.name));
          o.appendChild(el("span", "rac-b-itemcount", String(a.count)));
          on(o, "click", () => { addAttr(a.name); input.focus && input.focus(); });
          list.appendChild(o);
          shown = true;
        });
      }
    }
    list.hidden = !shown;
    input.setAttribute("aria-expanded", shown ? "true" : "false");
  }

  function sync() {
    drawChips();
    const full = spec.attrs.length >= MAX_ATTRS;
    input.hidden = full;

    const days = spec.range.kind === "days" ? spec.range.days : null;
    const preset = days !== null && PRESETS.some(([, d]) => d === days);
    if (extraBtn) { extraBtn.remove(); extraBtn = null; }
    if (days !== null && !preset) {
      extraBtn = button("rac-b-segbtn", `${days}d`, () => {});
      rangeSeg.group.insertBefore(extraBtn, allBtn);
      mark(extraBtn, true);
    }
    for (const [key, b] of rangeSeg.buttons) {
      mark(b, key === "all" ? spec.range.kind === "all" : preset && key === `d${days}`);
    }
    for (const [key, b] of kindSeg.buttons) mark(b, key === spec.kind);

    fill(avgSel, spec.avg === null || spec.avg === undefined ? "" : String(spec.avg));
    fill(numSel, String(spec.num));
    fill(pagesSel, spec.pages);
    fill(scaleSel, spec.scale || "");
    stats.checked = !!spec.stats;
    pagesSel.disabled = spec.inPrefix !== null && spec.inPrefix !== undefined;
    scaleWrap.hidden = spec.attrs.length < 2;

    const has = spec.attrs.length > 0;
    macro.textContent = has ? `{{plot: ${serialize(spec)}}}` : "{{plot}}";
    done.disabled = !has || pending;
    cancel.disabled = pending;
    hint.hidden = has;
    drawList();
  }

  function stopPreview() {
    if (preview && preview.destroy) preview.destroy();
    preview = null;
    clear(chartHost);
  }

  function schedulePreview() {
    token += 1;
    clearTimeout(timer);
    timer = null;
    if (spec.attrs.length === 0) {
      stopPreview();
      return;
    }
    const mine = token;
    timer = setTimeout(async () => {
      timer = null;
      const snap = spec;
      let model;
      try {
        model = await loadPreview(snap);
      } catch (err) {
        if (mine !== token || destroyed) return;
        stopPreview();
        chartHost.appendChild(el("div", "rac-b-note", "Could not load preview"));
        return;
      }
      if (mine !== token || destroyed) return;
      stopPreview();
      preview = renderPreview(chartHost, model, snap) || null;
    }, DEBOUNCE_MS);
  }

  async function submit() {
    if (pending || spec.attrs.length === 0) return;
    pending = true;
    error.hidden = true;
    sync();
    try {
      await onDone(spec);
    } catch (err) {
      if (destroyed) return;
      error.textContent = (err && err.message) || String(err);
      error.hidden = false;
    }
    if (destroyed) return;
    pending = false;
    sync();
  }

  function begin() {
    open = true;
    if (loadState === "idle") {
      loadState = "loading";
      Promise.resolve()
        .then(() => listAttrs())
        .then((rows) => { known = Array.isArray(rows) ? rows : []; loadState = "done"; })
        .catch(() => { loadState = "error"; })
        .then(() => { if (!destroyed) drawList(); });
    }
    drawList();
  }

  on(input, "focus", begin);
  on(list, "mousedown", (e) => e.preventDefault());
  on(input, "blur", () => { open = false; drawList(); });
  on(input, "input", () => {
    query = input.value;
    highlight = 0;
    begin();
  });
  on(input, "keydown", (e) => {
    const items = open && loadState === "done" ? matches() : [];
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) begin();
      else if (items.length) {
        highlight = (highlight + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length;
        drawList();
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (items.length && highlight < items.length) addAttr(items[highlight].name);
      else addAttr(input.value);
    } else if (e.key === "Escape") {
      if (open) { e.preventDefault(); open = false; drawList(); }
    } else if (e.key === "Backspace" && input.value === "" && spec.attrs.length) {
      set({ attrs: spec.attrs.slice(0, -1) });
    }
  });

  container.appendChild(root);
  sync();
  schedulePreview();

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      clearTimeout(timer);
      timer = null;
      stopPreview();
      for (const [n, type, fn] of bound) n.removeEventListener(type, fn);
      bound.length = 0;
      if (root.parentNode) root.parentNode.removeChild(root);
    },
  };
}

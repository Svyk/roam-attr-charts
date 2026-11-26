import { parseChartMacro } from "./data/syntax.js";
import { renderChart } from "./chart/render.js";
import { resolveTheme } from "./chart/theme.js";

const BUTTON_SELECTOR = "button.rm-xparser-default-plot";
const HIDDEN_CLASS = "rac-hidden-button";
const MACRO_START = /\{\{\s*plot\s*:/gi;

function blockUidFor(button) {
  const holder = button.closest?.("[id^='block-input-']") || button.closest?.(".roam-block[id]");
  const id = holder?.id;
  if (!id || id.length < 9) return null;
  return id.slice(-9);
}

function buttonIndexInBlock(button) {
  const block = button.closest?.(".roam-block") || button.closest?.("[id^='block-input-']");
  if (!block) return 0;
  const all = block.querySelectorAll(BUTTON_SELECTOR);
  const i = Array.prototype.indexOf.call(all, button);
  return i < 0 ? 0 : i;
}

function nthMacroSlice(blockString, index) {
  MACRO_START.lastIndex = 0;
  let m;
  let n = 0;
  while ((m = MACRO_START.exec(blockString)) !== null) {
    if (n === index) return blockString.slice(m.index);
    n += 1;
  }
  return blockString;
}

export function startMount({
  doc = globalThis.document,
  api = globalThis.roamAlphaAPI,
  loader,
  getDefaults,
  lifecycle,
  MutationObserverCtor = globalThis.MutationObserver,
  IntersectionObserverCtor = globalThis.IntersectionObserver,
}) {
  const mounts = new Map();
  const pending = new Set();
  let disposed = false;

  const io = IntersectionObserverCtor
    ? new IntersectionObserverCtor((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const entry = hostEntries.get(e.target);
        if (!entry) continue;
        io.unobserve(e.target);
        void load(entry);
      }
    }, { rootMargin: "200px" })
    : null;
  const hostEntries = new Map();

  const isConnected = (node) => (typeof node.isConnected === "boolean" ? node.isConnected : doc.contains(node));

  function onOpen(uid, { main }) {
    try {
      if (main) api.ui.mainWindow.openBlock({ block: { uid } });
      else api.ui.rightSidebar.addWindow({ window: { type: "block", "block-uid": uid } });
    } catch (error) {
      console.error("[attr-charts] open failed", error);
    }
  }

  function draw(entry, model) {
    entry.chart = renderChart(entry.host, model, entry.spec, {
      theme: resolveTheme(entry.host),
      onOpen,
      onRefresh: () => {
        loader.clear();
        void load(entry);
      },
    });
  }

  async function load(entry) {
    if (entry.destroyed) return;
    entry.wanted = true;
    const token = ++entry.token;
    let model;
    try {
      model = await loader.loadSeries(entry.spec);
    } catch (error) {
      model = { series: [], start: null, end: new Date(), error: error?.message || String(error) };
    }
    if (entry.destroyed || token !== entry.token) return;
    entry.model = model;
    entry.chart.update(model);
  }

  function destroy(entry) {
    if (entry.destroyed) return;
    entry.destroyed = true;
    if (io) io.unobserve(entry.host);
    hostEntries.delete(entry.host);
    try {
      entry.chart?.destroy();
    } catch (error) {
      console.error("[attr-charts] destroy failed", error);
    }
    entry.host.remove();
    entry.button.classList.remove(HIDDEN_CLASS);
    mounts.delete(entry.button);
  }

  async function mountButton(button) {
    if (disposed || mounts.has(button) || pending.has(button)) return;
    pending.add(button);
    try {
      const uid = blockUidFor(button);
      if (!uid) return;
      const index = buttonIndexInBlock(button);
      const pulled = await api.data.pull("[:block/string]", [":block/uid", uid]);
      if (disposed || !isConnected(button) || mounts.has(button)) return;
      const blockString = pulled?.[":block/string"];
      const parsed = typeof blockString === "string"
        ? parseChartMacro(nthMacroSlice(blockString, index), getDefaults())
        : { ok: false, error: "block not found", raw: "" };

      const next = button.nextSibling;
      if (next?.classList?.contains("rac-host")) next.remove();
      const host = doc.createElement("div");
      const isSpark = parsed.ok && parsed.spec.kind === "spark";
      host.setAttribute("class", `rac-host${isSpark ? " rac-host-spark" : ""}`);
      button.parentNode.insertBefore(host, button.nextSibling);
      button.classList.add(HIDDEN_CLASS);

      const entry = { button, host, uid, spec: parsed.ok ? parsed.spec : null, chart: null, model: null, token: 0, destroyed: false, wanted: false };
      mounts.set(button, entry);
      hostEntries.set(host, entry);

      if (!parsed.ok) {
        const state = doc.createElement("div");
        state.setAttribute("class", "rac-root");
        const text = doc.createElement("div");
        text.setAttribute("class", "rac-state");
        text.textContent = `plot: ${parsed.error}`;
        text.setAttribute("title", parsed.raw);
        state.appendChild(text);
        host.appendChild(state);
        entry.chart = { update() {}, destroy() {} };
        return;
      }

      draw(entry, null);
      if (io) io.observe(host);
      else void load(entry);
    } catch (error) {
      console.error("[attr-charts] mount failed", error);
    } finally {
      pending.delete(button);
    }
  }

  function scan(node) {
    if (node.nodeType !== 1) return;
    if (node.matches?.(BUTTON_SELECTOR)) void mountButton(node);
    if (node.querySelectorAll) node.querySelectorAll(BUTTON_SELECTOR).forEach((b) => void mountButton(b));
  }

  function sweepRemoved() {
    for (const entry of [...mounts.values()]) {
      if (!isConnected(entry.button) || !isConnected(entry.host)) destroy(entry);
    }
  }

  const domObserver = new MutationObserverCtor((records) => {
    let removed = false;
    for (const r of records) {
      if (r.removedNodes && r.removedNodes.length) removed = true;
      for (const n of r.addedNodes) scan(n);
    }
    if (removed) sweepRemoved();
  });
  lifecycle.observer(domObserver, doc.body, { childList: true, subtree: true });

  const themeObserver = new MutationObserverCtor(() => {
    for (const entry of mounts.values()) {
      if (!entry.chart || !entry.spec) continue;
      entry.chart.destroy();
      draw(entry, entry.model);
    }
  });
  lifecycle.observer(themeObserver, doc.documentElement, { attributes: true, attributeFilter: ["class"] });
  themeObserver.observe(doc.body, { attributes: true, attributeFilter: ["class"] });

  doc.querySelectorAll(BUTTON_SELECTOR).forEach((b) => void mountButton(b));

  function refreshAll() {
    loader.clear();
    for (const entry of mounts.values()) if (entry.wanted && entry.spec) void load(entry);
  }

  function unmountAll() {
    disposed = true;
    if (io) io.disconnect();
    for (const entry of [...mounts.values()]) destroy(entry);
    hostEntries.clear();
  }

  return { refreshAll, unmountAll };
}

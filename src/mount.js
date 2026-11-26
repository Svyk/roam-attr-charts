import { findMacros, parseChartMacro, replaceMacro, serializeSpec } from "./data/syntax.js";
import { renderChart } from "./chart/render.js";
import { resolveTheme } from "./chart/theme.js";
import { renderBuilder } from "./ui/builder.js";

const BUTTON_SELECTOR = "button.rm-xparser-default-plot";
const HIDDEN_CLASS = "rac-hidden-button";
const CONTEXT_LABEL = "Attribute Charts: Insert chart";
const STOPPED = ["mousedown", "mouseup", "pointerdown", "pointerup", "click", "dblclick"];
const BLOCK_ID_PREFIX = "block-input-";

function blockHolderFor(button) {
  return button.closest?.("[id^='block-input-']") || button.closest?.(".roam-block[id]");
}

function blockUidFor(button) {
  const id = blockHolderFor(button)?.id;
  if (!id || id.length < 9) return null;
  return id.slice(-9);
}

function windowIdFor(button, uid) {
  const id = blockHolderFor(button)?.id || "";
  if (!id.startsWith(BLOCK_ID_PREFIX) || !id.endsWith(`-${uid}`)) return null;
  return id.slice(BLOCK_ID_PREFIX.length, id.length - uid.length - 1) || null;
}

function buttonIndexInBlock(button) {
  const block = button.closest?.(".roam-block") || button.closest?.("[id^='block-input-']");
  if (!block) return 0;
  const all = block.querySelectorAll(BUTTON_SELECTOR);
  const i = Array.prototype.indexOf.call(all, button);
  return i < 0 ? 0 : i;
}

export function startMount({
  doc = globalThis.document,
  api = globalThis.roamAlphaAPI,
  loader,
  attrIndex,
  comments,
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

  function setHostClass(entry, building) {
    const spark = !building && entry.spec?.kind === "spark";
    entry.host.setAttribute(
      "class",
      `rac-host dont-focus-block${spark ? " rac-host-spark" : ""}${building ? " rac-host-building" : ""}`,
    );
  }

  function pointUids(model) {
    const uids = [];
    for (const s of model?.series || []) for (const p of s.points || []) if (p.uid) uids.push(p.uid);
    return uids;
  }

  function editText(entry) {
    const windowId = windowIdFor(entry.button, entry.uid);
    if (!windowId) return;
    try {
      const result = api.ui.setBlockFocusAndSelection({ location: { "block-uid": entry.uid, "window-id": windowId } });
      if (result && typeof result.catch === "function") result.catch((error) => console.error("[attr-charts] edit text failed", error));
    } catch (error) {
      console.error("[attr-charts] edit text failed", error);
    }
  }

  function applyComments(entry, map) {
    if (entry.destroyed || !entry.chart) return;
    if (!map.size && !entry.comments.size) return;
    entry.comments = map;
    entry.chart.setComments(map);
  }

  async function loadComments(entry, token) {
    const uids = pointUids(entry.model);
    if (!uids.length) return;
    try {
      const map = await comments.load(uids);
      if (token !== entry.token) return;
      applyComments(entry, map);
    } catch (error) {
      console.error("[attr-charts] comments failed", error);
    }
  }

  async function addComment(entry, uid, text) {
    await comments.add(uid, text);
    try {
      applyComments(entry, await comments.load(pointUids(entry.model)));
    } catch (error) {
      console.error("[attr-charts] comments failed", error);
    }
  }

  function draw(entry, model) {
    entry.chart = renderChart(entry.host, model, entry.spec, {
      theme: resolveTheme(entry.host),
      comments: entry.comments,
      onOpen,
      onEdit: () => openBuilder(entry, entry.spec),
      onEditText: () => editText(entry),
      onRefresh: () => {
        loader.clear();
        comments.clear();
        void load(entry);
      },
      onComment: (uid, text) => addComment(entry, uid, text),
    });
  }

  async function load(entry) {
    if (entry.destroyed || entry.builder || !entry.chart) return;
    entry.wanted = true;
    const token = ++entry.token;
    let model;
    try {
      model = await loader.loadSeries(entry.spec);
    } catch (error) {
      model = { series: [], start: null, end: new Date(), error: error?.message || String(error) };
    }
    if (entry.destroyed || token !== entry.token || !entry.chart) return;
    entry.model = model;
    entry.chart.update(model);
    if (entry.spec.kind !== "spark" && !model.error) await loadComments(entry, token);
  }

  function clearView(entry) {
    try {
      entry.chart?.destroy();
    } catch (error) {
      console.error("[attr-charts] destroy failed", error);
    }
    entry.chart = null;
    entry.state?.remove();
    entry.state = null;
  }

  function showState(entry, message, title) {
    clearView(entry);
    const state = doc.createElement("div");
    state.setAttribute("class", "rac-root");
    for (const type of STOPPED) state.addEventListener(type, (e) => e.stopPropagation());
    const text = doc.createElement("div");
    text.setAttribute("class", "rac-state");
    text.textContent = message;
    if (title) text.setAttribute("title", title);
    state.appendChild(text);
    const edit = doc.createElement("button");
    edit.setAttribute("type", "button");
    edit.setAttribute("class", "rac-state-edit");
    edit.textContent = "Edit chart";
    edit.addEventListener("click", () => openBuilder(entry, parseChartMacro("{{plot}}", getDefaults()).spec));
    state.appendChild(edit);
    entry.host.appendChild(state);
    entry.state = state;
  }

  function closeBuilder(entry) {
    if (!entry.builder) return;
    try {
      entry.builder.destroy();
    } catch (error) {
      console.error("[attr-charts] builder destroy failed", error);
    }
    entry.builder = null;
  }

  function cancelBuilder(entry) {
    if (entry.destroyed) return;
    closeBuilder(entry);
    setHostClass(entry, false);
    if (!entry.spec) {
      showState(entry, "plot: no attribute chosen");
      return;
    }
    draw(entry, entry.model);
    if (!entry.model) void load(entry);
  }

  async function finishBuilder(entry, spec) {
    const pulled = await api.data.pull("[:block/string]", [":block/uid", entry.uid]);
    const string = pulled?.[":block/string"];
    const next = typeof string === "string" ? replaceMacro(string, entry.index, serializeSpec(spec)) : null;
    if (next === null) throw new Error("the block changed; reopen the builder");
    if (next === string) {
      closeBuilder(entry);
      entry.spec = spec;
      setHostClass(entry, false);
      draw(entry, entry.model);
      if (!entry.model) void load(entry);
      return;
    }
    await api.updateBlock({ block: { uid: entry.uid, string: next } });
  }

  function openBuilder(entry, spec) {
    if (entry.destroyed || entry.builder) return;
    entry.token += 1;
    clearView(entry);
    setHostClass(entry, true);
    entry.builder = renderBuilder(entry.host, {
      spec,
      theme: resolveTheme(entry.host),
      listAttrs: () => attrIndex.list(),
      loadPreview: (next) => loader.loadSeries(next),
      renderPreview: (el, model, next) => renderChart(el, model, next, { theme: resolveTheme(entry.host) }),
      serialize: serializeSpec,
      onDone: (next) => finishBuilder(entry, next),
      onCancel: () => cancelBuilder(entry),
    });
  }

  function destroy(entry) {
    if (entry.destroyed) return;
    entry.destroyed = true;
    if (io) io.unobserve(entry.host);
    hostEntries.delete(entry.host);
    closeBuilder(entry);
    clearView(entry);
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
      let parsed;
      if (typeof blockString === "string") {
        const macro = findMacros(blockString)[index];
        parsed = parseChartMacro(macro ? blockString.slice(macro.start, macro.end) : blockString, getDefaults());
      } else {
        parsed = { ok: false, error: "block not found", raw: "" };
      }

      const next = button.nextSibling;
      if (next?.classList?.contains("rac-host")) next.remove();
      const host = doc.createElement("div");
      button.parentNode.insertBefore(host, button.nextSibling);
      button.classList.add(HIDDEN_CLASS);

      const entry = {
        button, host, uid, index,
        spec: parsed.ok && !parsed.empty ? parsed.spec : null,
        chart: null, builder: null, state: null, model: null, comments: new Map(),
        token: 0, destroyed: false, wanted: false,
      };
      setHostClass(entry, false);
      mounts.set(button, entry);
      hostEntries.set(host, entry);

      if (!parsed.ok) {
        showState(entry, `plot: ${parsed.error}`, parsed.raw);
        return;
      }
      if (parsed.empty) {
        openBuilder(entry, parsed.spec);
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
      if (entry.builder) {
        const root = entry.host.querySelectorAll(".rac-builder")[0];
        if (!root) continue;
        if (resolveTheme(entry.host).dark) root.classList.add("rac-dark");
        else root.classList.remove("rac-dark");
        continue;
      }
      if (!entry.chart || !entry.spec) continue;
      entry.chart.destroy();
      draw(entry, entry.model);
    }
  });
  lifecycle.observer(themeObserver, doc.documentElement, { attributes: true, attributeFilter: ["class"] });
  themeObserver.observe(doc.body, { attributes: true, attributeFilter: ["class"] });

  doc.querySelectorAll(BUTTON_SELECTOR).forEach((b) => void mountButton(b));

  async function insertChart(context) {
    try {
      const uid = context?.["block-uid"];
      if (!uid || context["read-only?"]) return;
      const pulled = await api.data.pull("[:block/string :block/order {:block/_children [:block/uid]}]", [":block/uid", uid]);
      const string = typeof pulled?.[":block/string"] === "string" ? pulled[":block/string"] : context["block-string"];
      if (typeof string === "string" && string.trim() === "") {
        await api.updateBlock({ block: { uid, string: "{{plot}}" } });
        return;
      }
      const parents = pulled?.[":block/_children"];
      const parentUid = (Array.isArray(parents) ? parents[0] : parents)?.[":block/uid"];
      const order = pulled?.[":block/order"];
      if (!parentUid || typeof order !== "number") throw new Error("could not find the parent of the clicked block");
      await api.createBlock({ location: { "parent-uid": parentUid, order: order + 1 }, block: { string: "{{plot}}" } });
    } catch (error) {
      console.error("[attr-charts] insert chart failed", error);
    }
  }

  const ready = api?.ui?.blockContextMenu
    ? lifecycle.command(api.ui.blockContextMenu, { label: CONTEXT_LABEL, callback: insertChart })
      .catch((error) => console.error("[attr-charts] context menu failed", error))
    : Promise.resolve();

  function refreshAll() {
    loader.clear();
    comments.clear();
    for (const entry of mounts.values()) if (entry.wanted && entry.spec) void load(entry);
  }

  function unmountAll() {
    disposed = true;
    if (io) io.disconnect();
    for (const entry of [...mounts.values()]) destroy(entry);
    hostEntries.clear();
  }

  return { refreshAll, unmountAll, ready };
}

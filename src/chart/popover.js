const STOP = ["keydown", "keyup", "keypress", "beforeinput", "input", "paste", "copy", "cut"];
const MAX_REPLIES = 3;

const inside = (box, n) => {
  for (; n; n = n.parentNode) if (n === box) return true;
  return false;
};

export function createPopover(root, { onOpen, onComment, onClose } = {}) {
  const doc = root.ownerDocument || globalThis.document;
  let el = null;
  let dateEl = null;
  let rowsBox = null;
  let errBox = null;
  let input = null;
  let send = null;
  let view = null;
  let targetKey = null;
  let pending = false;
  let docDown = null;
  const local = new Map();

  const make = (tag, cls, text) => {
    const n = doc.createElement(tag);
    if (cls) n.setAttribute("class", cls);
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const button = (cls, label, text) => {
    const b = make("button", cls, text);
    b.setAttribute("type", "button");
    b.setAttribute("title", label);
    b.setAttribute("aria-label", label);
    return b;
  };
  const attrUp = (n, name) => {
    for (; n && n !== el; n = n.parentNode) {
      const v = n.getAttribute && n.getAttribute(name);
      if (v !== null && v !== undefined) return v;
    }
    return null;
  };
  const target = () => (view && view.rows.find((r) => r.key === targetKey)) || (view && view.rows[0]) || null;

  function repliesFor(row) {
    const extra = local.get(row.uid);
    const shown = extra && row.replies.length <= extra.base ? row.replies.concat(extra.items) : row.replies;
    if (extra && !(row.replies.length <= extra.base)) local.delete(row.uid);
    return shown;
  }

  function renderRows() {
    while (rowsBox.firstChild) rowsBox.removeChild(rowsBox.firstChild);
    const multi = view.rows.length > 1 && !!onComment;
    for (const r of view.rows) {
      const box = make("div", "rac-pop-item");
      const row = make("div", `rac-pop-row${multi && r === target() ? " rac-pop-target" : ""}`);
      row.appendChild(make("span", `rac-swatch rac-sw${r.key}`));
      const name = make("span", "rac-pop-name", r.name);
      if (multi) name.setAttribute("data-pop-pick", String(r.key));
      row.appendChild(name);
      row.appendChild(make("span", "rac-pop-value", r.value));
      if (onOpen) {
        const open = button("rac-pop-open", `Open ${r.name} block`, "Open");
        open.setAttribute("data-pop-open", r.uid);
        row.appendChild(open);
      }
      box.appendChild(row);
      const replies = repliesFor(r);
      if (replies.length) {
        const list = make("div", "rac-pop-replies");
        replies.slice(-MAX_REPLIES).forEach((t) => list.appendChild(make("div", "rac-pop-reply", t)));
        if (replies.length > MAX_REPLIES) list.appendChild(make("div", "rac-pop-more", `+${replies.length - MAX_REPLIES} more`));
        box.appendChild(list);
      }
      rowsBox.appendChild(box);
    }
  }

  function syncComposer() {
    if (!input) return;
    const t = target();
    if (t) input.setAttribute("placeholder", `Comment on ${t.name}…`);
    input.disabled = pending;
    send.disabled = pending;
  }

  function submit() {
    const t = target();
    const text = input.value.trim();
    if (pending || !t || !text) return;
    const mine = el;
    const focused = doc.activeElement === input;
    pending = true;
    errBox.textContent = "";
    errBox.style.display = "none";
    syncComposer();
    let p;
    try {
      p = Promise.resolve(onComment(t.uid, text));
    } catch (err) {
      p = Promise.reject(err);
    }
    p.then(
      () => {
        if (el !== mine) return;
        pending = false;
        input.value = "";
        const extra = local.get(t.uid) || { base: t.replies.length, items: [] };
        extra.items.push(text);
        local.set(t.uid, extra);
        renderRows();
        syncComposer();
        if (focused && input.focus) input.focus();
      },
      (err) => {
        if (el !== mine) return;
        pending = false;
        errBox.textContent = err && err.message ? err.message : String(err);
        errBox.style.display = "block";
        syncComposer();
        if (focused && input.focus) input.focus();
      },
    );
  }

  function onClick(ev) {
    ev.stopPropagation();
    const act = attrUp(ev.target, "data-pop-act");
    if (act === "close") return close();
    if (act === "send") return submit();
    const uid = attrUp(ev.target, "data-pop-open");
    if (uid !== null) {
      if (onOpen) onOpen(uid, { main: !!ev.shiftKey });
      return;
    }
    const key = attrUp(ev.target, "data-pop-pick");
    if (key !== null) {
      targetKey = Number(key);
      renderRows();
      syncComposer();
    }
  }

  function onKeydown(ev) {
    ev.stopPropagation();
    if (ev.key === "Escape") {
      close();
    } else if (ev.key === "Enter" && ev.target === input && !ev.isComposing) {
      if (ev.preventDefault) ev.preventDefault();
      submit();
    }
  }

  const stop = (ev) => ev.stopPropagation();

  function onDocDown(ev) {
    if (!inside(root, ev.target)) close();
  }

  function build() {
    el = make("div", "rac-pop");
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-label", "Point details");
    const head = make("div", "rac-pop-head");
    dateEl = make("span", "rac-pop-date");
    const x = button("rac-pop-close", "Close", "×");
    x.setAttribute("data-pop-act", "close");
    head.appendChild(dateEl);
    head.appendChild(x);
    rowsBox = make("div", "rac-pop-rows");
    el.appendChild(head);
    el.appendChild(rowsBox);
    errBox = make("div", "rac-pop-error");
    errBox.setAttribute("role", "alert");
    errBox.style.display = "none";
    if (onComment) {
      const form = make("div", "rac-pop-form");
      input = make("input", "rac-pop-input");
      input.setAttribute("type", "text");
      input.setAttribute("aria-label", "Comment");
      send = button("rac-pop-send", "Comment", "Comment");
      send.setAttribute("data-pop-act", "send");
      form.appendChild(input);
      form.appendChild(send);
      el.appendChild(errBox);
      el.appendChild(form);
    }
    STOP.filter((t) => t !== "keydown").forEach((t) => el.addEventListener(t, stop));
    el.addEventListener("keydown", onKeydown);
    el.addEventListener("click", onClick);
    root.appendChild(el);
    docDown = onDocDown;
    doc.addEventListener("pointerdown", docDown, true);
  }

  function teardown() {
    if (!el) return false;
    doc.removeEventListener("pointerdown", docDown, true);
    STOP.filter((t) => t !== "keydown").forEach((t) => el.removeEventListener(t, stop));
    el.removeEventListener("keydown", onKeydown);
    el.removeEventListener("click", onClick);
    if (el.parentNode) el.parentNode.removeChild(el);
    el = dateEl = rowsBox = errBox = input = send = view = null;
    docDown = null;
    targetKey = null;
    pending = false;
    local.clear();
    return true;
  }

  function show(next) {
    const fresh = !el;
    if (fresh) build();
    if (view && view.date !== next.date && !pending) {
      if (input) input.value = "";
      errBox.textContent = "";
      errBox.style.display = "none";
    }
    view = next;
    if (!view.rows.some((r) => r.key === targetKey)) targetKey = view.rows[0].key;
    dateEl.textContent = view.date;
    el.style.left = `${Math.round(view.left)}px`;
    el.style.top = `${Math.round(view.top)}px`;
    el.style.width = `${Math.round(view.width)}px`;
    renderRows();
    syncComposer();
  }

  function close() {
    if (teardown() && onClose) onClose();
  }

  return {
    show,
    close,
    destroy: teardown,
    isOpen: () => !!el,
    node: () => el,
  };
}

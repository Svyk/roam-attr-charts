
function parseSimple(sel) {
  const m = /^([a-zA-Z0-9]*)((?:\.[\w-]+)*)(?:\[(\w+)\^='([^']*)'\])?$/.exec(sel);
  if (!m) throw new Error(`fake-dom: unsupported selector ${sel}`);
  return { tag: m[1], classes: m[2] ? m[2].split(".").filter(Boolean) : [], attr: m[3], prefix: m[4] };
}

export function createFakeDom() {
  const doc = {};
  const mutationObservers = [];
  const intersectionObservers = [];

  class El {
    constructor(tagName) {
      this.tagName = tagName;
      this.ownerDocument = doc;
      this.attrs = {};
      this.children = [];
      this.parentNode = null;
      this.listeners = [];
      this.style = { setProperty() {} };
      this._text = "";
      this.nodeType = 1;
      this.clientWidth = 400;
    }
    get parentElement() { return this.parentNode; }
    get id() { return this.attrs.id || ""; }
    get classList() {
      const get = () => (this.attrs.class || "").split(" ").filter(Boolean);
      return {
        add: (c) => { const l = get(); if (!l.includes(c)) this.attrs.class = [...l, c].join(" "); },
        remove: (c) => { this.attrs.class = get().filter((x) => x !== c).join(" "); },
        contains: (c) => get().includes(c),
      };
    }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    appendChild(c) { return this.insertBefore(c, null); }
    insertBefore(c, ref) {
      if (c.parentNode) c.parentNode.removeChild(c);
      c.parentNode = this;
      const i = ref ? this.children.indexOf(ref) : -1;
      if (i < 0) this.children.push(c);
      else this.children.splice(i, 0, c);
      return c;
    }
    removeChild(c) { this.children = this.children.filter((x) => x !== c); c.parentNode = null; return c; }
    remove() { if (this.parentNode) this.parentNode.removeChild(this); }
    get firstChild() { return this.children[0] || null; }
    get nextSibling() {
      if (!this.parentNode) return null;
      const sibs = this.parentNode.children;
      return sibs[sibs.indexOf(this) + 1] || null;
    }
    set textContent(v) { this._text = String(v); }
    get textContent() { return this._text + this.children.map((c) => c.textContent).join(""); }
    get isConnected() {
      for (let n = this; n; n = n.parentNode) if (n === doc.documentElement) return true;
      return false;
    }
    contains(n) { for (; n; n = n.parentNode) if (n === this) return true; return false; }
    matches(sel) {
      const { tag, classes, attr, prefix } = parseSimple(sel);
      if (tag && tag.toLowerCase() !== this.tagName.toLowerCase()) return false;
      if (!classes.every((c) => this.classList.contains(c))) return false;
      if (attr && !String(this.attrs[attr] || "").startsWith(prefix)) return false;
      return true;
    }
    closest(sel) {
      for (let n = this; n; n = n.parentNode) if (n.matches && n.matches(sel)) return n;
      return null;
    }
    querySelectorAll(sel) {
      const out = [];
      const walk = (n) => { for (const c of n.children) { if (c.matches(sel)) out.push(c); walk(c); } };
      walk(this);
      return out;
    }
    addEventListener(type, fn) { this.listeners.push({ type, fn }); }
    removeEventListener(type, fn) { this.listeners = this.listeners.filter((l) => l.type !== type || l.fn !== fn); }
    getBoundingClientRect() { return { left: 0, top: 0 }; }
  }

  doc.documentElement = new El("html");
  doc.body = new El("body");
  doc.documentElement.appendChild(doc.body);
  doc.createElement = (t) => new El(t);
  doc.createElementNS = (_ns, t) => new El(t);
  doc.contains = (n) => doc.documentElement.contains(n);
  doc.querySelectorAll = (sel) => doc.documentElement.querySelectorAll(sel);
  doc.defaultView = { getComputedStyle: () => ({ backgroundColor: "rgba(0, 0, 0, 0)" }) };

  class MutationObserver {
    constructor(cb) { this.cb = cb; this.targets = []; this.connected = true; mutationObservers.push(this); }
    observe(target, options) { this.targets.push({ target, options }); this.connected = true; }
    disconnect() { this.connected = false; }
  }
  class IntersectionObserver {
    constructor(cb, options) { this.cb = cb; this.options = options; this.watched = new Set(); this.connected = true; intersectionObservers.push(this); }
    observe(el) { this.watched.add(el); }
    unobserve(el) { this.watched.delete(el); }
    disconnect() { this.watched.clear(); this.connected = false; }
  }

  return {
    doc,
    El,
    MutationObserver,
    IntersectionObserver,
    mutationObservers,
    intersectionObservers,
    notifyTree(added = [], removed = []) {
      for (const o of mutationObservers) {
        if (o.connected && o.targets.some((t) => t.options.childList)) o.cb([{ addedNodes: added, removedNodes: removed }]);
      }
    },
    notifyClass() {
      for (const o of mutationObservers) {
        if (o.connected && o.targets.some((t) => t.options.attributes)) o.cb([{ addedNodes: [], removedNodes: [], type: "attributes" }]);
      }
    },
    intersect(el) {
      for (const o of intersectionObservers) {
        if (o.connected && o.watched.has(el)) o.cb([{ target: el, isIntersecting: true }]);
      }
    },
    chartBlock(parent, uid) {
      const block = new El("div");
      block.setAttribute("class", "roam-block");
      block.setAttribute("id", `block-input-fakeuser-body-outline-pageuid00-${uid}`);
      parent.appendChild(block);
      return block;
    },
    chartButton(block) {
      const b = new El("button");
      b.setAttribute("class", "bp3-button rm-xparser-default-plot");
      block.appendChild(b);
      return b;
    },
    count(sel) { return doc.querySelectorAll(sel).length; },
  };
}

export const flush = () => new Promise((resolve) => setImmediate(resolve));

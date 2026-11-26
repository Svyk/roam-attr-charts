import { createFakeDom } from "./fake-dom.js";

export function createChartDom() {
  const dom = createFakeDom();
  const { doc, El } = dom;
  doc.listeners = [];
  doc.activeElement = null;
  doc.addEventListener = (type, fn, capture) => doc.listeners.push({ type, fn, capture });
  doc.removeEventListener = (type, fn) => {
    doc.listeners = doc.listeners.filter((l) => l.type !== type || l.fn !== fn);
  };
  doc.fire = (type, ev = {}) => {
    for (const l of doc.listeners.filter((x) => x.type === type)) l.fn({ stopPropagation() {}, preventDefault() {}, ...ev });
  };
  El.prototype.fire = function fire(type, ev = {}) {
    const e = { target: this, stopPropagation() { e.stopped = true; }, preventDefault() { e.prevented = true; }, ...ev };
    for (let n = this; n && !e.stopped; n = n.parentNode) {
      for (const l of n.listeners.filter((x) => x.type === type)) l.fn(e);
    }
    return e;
  };
  const walk = (n, out = []) => {
    out.push(n);
    n.children.forEach((c) => walk(c, out));
    return out;
  };
  const cls = (n) => (n.attrs.class || "").split(" ");
  return {
    ...dom,
    walk,
    cls,
    byClass: (root, c) => walk(root).filter((n) => cls(n).includes(c)),
    countListeners: (root) => walk(root).reduce((n, x) => n + x.listeners.length, 0),
    box(width = 400) {
      const c = new El("div");
      c.clientWidth = width;
      return c;
    },
  };
}

import { createFakeDom, flush } from "./fake-dom.js";

export { flush };

export function createBuilderDom() {
  const dom = createFakeDom();
  const fire = (target, type, init = {}) => {
    const e = {
      type,
      target,
      defaultPrevented: false,
      stopped: false,
      ...init,
      stopPropagation() { this.stopped = true; },
      preventDefault() { this.defaultPrevented = true; },
    };
    for (let n = target; n && !e.stopped; n = n.parentNode) {
      for (const l of [...n.listeners]) if (l.type === type) l.fn(e);
    }
    return e;
  };
  const type = (input, text) => {
    input.value = text;
    return fire(input, "input");
  };
  const key = (target, k) => fire(target, "keydown", { key: k });
  const all = (root, sel) => root.querySelectorAll(sel);
  const one = (root, sel) => all(root, sel)[0] || null;
  const countListeners = (n) => n.listeners.length + n.children.reduce((s, c) => s + countListeners(c), 0);
  return { ...dom, fire, type, key, all, one, countListeners };
}

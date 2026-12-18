export class Element extends EventTarget {
  children = [];
  classList = { add() {} };
  value = '';
  constructor(doc) { super(); this.ownerDocument = doc; }
  setAttribute(name, value) { this[name] = value; }
  append(...items) { this.children.push(...items); }
  replaceChildren(...items) { this.children = items; }
  remove() { this.removed = true; }
}

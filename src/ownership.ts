import { remove } from '@vue/shared';
import type { Context } from './context';

type Disposer = () => void;

const owned = new WeakMap<Node, Disposer[]>();

let owner: Node | undefined;

export const setOwner = (node: Node | undefined) => {
  const previous = owner;
  owner = node;
  return previous;
};

export const own = (dispose: Disposer, node = owner) => {
  if (!node) return;
  const list = owned.get(node);
  if (list) list.push(dispose);
  else owned.set(node, [dispose]);
};

export const disown = (dispose: Disposer, node: Node) =>
  remove(owned.get(node) || [], dispose);

// owned by both the context and the node; whichever is torn down first runs
// the cleanup, once
export const addCleanup = (ctx: Context, cleanup: () => void, node?: Node) => {
  ctx.cleanups.push(cleanup);
  own(() => {
    const i = ctx.cleanups.indexOf(cleanup);
    if (i > -1) {
      ctx.cleanups.splice(i, 1);
      cleanup();
    }
  }, node);
};

export const disposeSubtree = (node: Node) => {
  const list = owned.get(node);
  if (list) {
    owned.delete(node);
    for (const fn of list) fn();
  }
  let child = node.firstChild;
  while (child) {
    const next = child.nextSibling;
    disposeSubtree(child);
    child = next;
  }
};

import { afterEach, describe, expect, test } from 'vitest';
import { createApp, nextTick, reactive } from '../src';

// template.content belongs to an inert document, where custom elements never
// upgrade; a binding that runs before the upgrade falls back to an attribute

class XToggle extends HTMLElement {
  static observedAttributes = ['open'];
  #open = false;
  get open() {
    return this.#open;
  }
  set open(value: boolean) {
    this.#open = Boolean(value);
  }
  attributeChangedCallback(
    name: string,
    _old: string | null,
    value: string | null
  ) {
    if (name === 'open') this.#open = value !== null;
  }
}
class XList extends HTMLElement {
  items: unknown = undefined;
}
customElements.define('x-toggle', XToggle);
customElements.define('x-list', XList);

const mount = (markup: string, data: object = {}) => {
  const root = document.createElement('div');
  root.innerHTML = markup;
  document.body.append(root);
  createApp(data).mount(root);
  return root;
};
const toggle = (root: Element) => root.querySelector('x-toggle') as XToggle;
const list = (root: Element) => root.querySelector('x-list') as XList;

afterEach(() => document.body.replaceChildren());

describe('bindings on custom elements inside <template> blocks', () => {
  test('a boolean false sets the property inside <template v-if>', () => {
    const root = mount(
      '<template v-if="true"><x-toggle :open="false"></x-toggle></template>'
    );
    expect(toggle(root).open).toBe(false);
    expect(toggle(root).hasAttribute('open')).toBe(false);
  });

  test('an array reaches the property inside a keyed <template v-for>', () => {
    const root = mount(
      '<template v-for="row in rows" :key="row.id"><x-list :items="row.items"></x-list></template>',
      { rows: [{ id: 1, items: ['a', 'b'] }] }
    );
    expect(list(root).items).toEqual(['a', 'b']);
    expect(list(root).hasAttribute('items')).toBe(false);
  });

  test('an object reaches the property inside <template v-if>', () => {
    const root = mount(
      '<template v-if="true"><x-list :items="{ a: 1 }"></x-list></template>'
    );
    expect(list(root).items).toEqual({ a: 1 });
    expect(list(root).hasAttribute('items')).toBe(false);
  });

  test('<template v-for> with v-if on the same element', () => {
    const root = mount(
      '<template v-for="n in [1]" v-if="true"><x-toggle :open="false"></x-toggle></template>'
    );
    expect(toggle(root).open).toBe(false);
    expect(toggle(root).hasAttribute('open')).toBe(false);
  });

  test('a template nested inside a template', () => {
    const root = mount(
      '<template v-if="true"><section><template v-if="true"><x-toggle :open="false"></x-toggle></template></section></template>'
    );
    expect(toggle(root).open).toBe(false);
    expect(toggle(root).hasAttribute('open')).toBe(false);
  });

  test('a <div v-for> nested inside a <template v-if>', () => {
    const root = mount(
      '<template v-if="true"><div v-for="n in [1]"><x-toggle :open="false"></x-toggle></div></template>'
    );
    expect(toggle(root).open).toBe(false);
    expect(toggle(root).hasAttribute('open')).toBe(false);
  });

  test('leaves no stale attribute as the value changes', async () => {
    const state = reactive({ isOpen: false });
    const root = mount(
      '<template v-if="true"><x-toggle :open="isOpen"></x-toggle></template>',
      state
    );
    const el = toggle(root);
    expect(el.open).toBe(false);
    state.isOpen = true;
    await nextTick();
    expect(el.open).toBe(true);
    state.isOpen = false;
    await nextTick();
    expect(el.open).toBe(false);
    expect(el.hasAttribute('open')).toBe(false);
  });

  test('a v-scope $template whose host is inside a <template v-if>', () => {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<template id="tpl"><x-toggle :open="false"></x-toggle></template>'
    );
    const root = mount(
      `<template v-if="true"><div v-scope="{ $template: '#tpl' }"></div></template>`
    );
    expect(toggle(root).open).toBe(false);
    expect(toggle(root).hasAttribute('open')).toBe(false);
  });

  test('nested template content stays inert until its own block renders it', () => {
    const root = mount(
      '<template v-if="true"><template v-if="false"><x-toggle></x-toggle></template></template>'
    );
    expect(toggle(root)).toBeNull();
  });
});

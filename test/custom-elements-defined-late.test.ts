import { afterEach, describe, expect, test } from 'vitest';
import { createApp, nextTick, reactive } from '../src';

// a binding that runs before its custom element is defined finds none of the
// element's properties, so it must not settle for an attribute

let uid = 0;
const define = (name: string) => {
  class Late extends HTMLElement {
    static observedAttributes = ['open'];
    #open = false;
    items: unknown = undefined;
    label = '';
    get open() {
      return this.#open;
    }
    set open(value: boolean) {
      this.#open = Boolean(value);
    }
    attributeChangedCallback(
      attr: string,
      _old: string | null,
      value: string | null
    ) {
      if (attr === 'open') this.#open = value !== null;
    }
  }
  customElements.define(name, Late);
};

type Late = HTMLElement & { open: boolean; items: unknown; label: string };

const setup = (attrs: string, data: object = {}, attach = true) => {
  const name = `late-el-${++uid}`;
  const root = document.createElement('div');
  root.innerHTML = `<${name} ${attrs}></${name}>`;
  if (attach) document.body.append(root);
  createApp(data).mount(root);
  return { name, el: root.firstElementChild as Late };
};

// whenDefined resolves on a microtask, and the scheduler flushes on another
const settle = async () => {
  await nextTick();
  await nextTick();
};

afterEach(() => document.body.replaceChildren());

describe('bindings on a custom element defined after mount', () => {
  test('false reaches the property, not the attribute "false"', async () => {
    const { name, el } = setup(':open="false"');
    expect(el.hasAttribute('open')).toBe(false);

    define(name);
    await settle();

    expect(el.open).toBe(false);
    expect(el.hasAttribute('open')).toBe(false);
  });

  test('an array reaches the property', async () => {
    const { name, el } = setup(':items="rows"', { rows: [{ id: 1 }] });
    expect(el.hasAttribute('items')).toBe(false);

    define(name);
    await settle();

    expect(el.items).toEqual([{ id: 1 }]);
    expect(el.hasAttribute('items')).toBe(false);
  });

  test('a string reaches a property the element does not read from attributes', async () => {
    const { name, el } = setup(`:label="'Save'"`);

    define(name);
    await settle();

    expect(el.label).toBe('Save');
    expect(el.hasAttribute('label')).toBe(false);
  });

  test('leaves no stale attribute as the value changes', async () => {
    const state = reactive({ isOpen: true });
    const { name, el } = setup(':open="isOpen"', state);

    define(name);
    await settle();
    expect(el.open).toBe(true);

    state.isOpen = false;
    await settle();

    expect(el.open).toBe(false);
    expect(el.hasAttribute('open')).toBe(false);
  });

  test('a change made before the held values apply wins', async () => {
    const state = reactive({ isOpen: false });
    const { name, el } = setup(':open="isOpen"', state);

    state.isOpen = true;
    define(name);
    await settle();

    expect(el.open).toBe(true);
  });

  test('an element outside the document is upgraded and gets its properties', async () => {
    const { name, el } = setup(':open="false" :items="[1]"', {}, false);

    define(name);
    await settle();

    expect(el.open).toBe(false);
    expect(el.items).toEqual([1]);
  });

  test('a hyphenated name stays an attribute', async () => {
    const { name, el } = setup(`:aria-label="'Close'" :data-state="false"`);

    define(name);
    await settle();

    expect(el.getAttribute('aria-label')).toBe('Close');
    expect(el.getAttribute('data-state')).toBe('false');
  });

  test('a name the element has no property for becomes an attribute once it is defined', async () => {
    const { name, el } = setup(`:variant="'primary'" :flag="false"`);

    define(name);
    await settle();

    expect(el.getAttribute('variant')).toBe('primary');
    expect(el.getAttribute('flag')).toBe('false');
  });

  test('a tag that is never defined keeps its string and true attributes', async () => {
    const { el } = setup(`:variant="'primary'" :size="2" :active="true"`);
    await settle();

    expect(el.getAttribute('variant')).toBe('primary');
    expect(el.getAttribute('size')).toBe('2');
    expect(el.getAttribute('active')).toBe('true');
  });

  test('a property every element has is set at once', () => {
    const { el } = setup(`:title="'Tip'" :hidden="false"`);

    expect(el.title).toBe('Tip');
    expect(el.hidden).toBe(false);
    expect(el.hasAttribute('hidden')).toBe(false);
  });

  test('an object v-bind holds its keys too', async () => {
    const { name, el } = setup(`v-bind="{ open: false, items: [1] }"`);

    define(name);
    await settle();

    expect(el.open).toBe(false);
    expect(el.items).toEqual([1]);
    expect(el.hasAttribute('open')).toBe(false);
  });

  test('an element whose upgrade fails is not held again', async () => {
    const { name, el } = setup(':open="false"');
    let calls = 0;
    const whenDefined = customElements.whenDefined.bind(customElements);
    customElements.whenDefined = (tag: string) => (calls++, whenDefined(tag));
    const swallow = (e: ErrorEvent) => e.preventDefault();
    window.addEventListener('error', swallow);
    try {
      customElements.define(
        name,
        class extends HTMLElement {
          // throwing before super() leaves the element un-upgraded
          // oxlint-disable-next-line constructor-super
          constructor() {
            throw Error('upgrade failed');
          }
        }
      );
      await settle();
      await settle();
    } finally {
      customElements.whenDefined = whenDefined;
      window.removeEventListener('error', swallow);
    }

    expect(calls).toBe(0);
    expect(el.getAttribute('open')).toBe('false');
  });

  test('a property with only a getter keeps the attribute, and the other values apply', async () => {
    const { name, el } = setup(`:label="'Save'" :items="[1]"`);

    customElements.define(
      name,
      class extends HTMLElement {
        items: unknown = undefined;
        get label() {
          return this.getAttribute('label');
        }
      }
    );
    await settle();

    expect(el.getAttribute('label')).toBe('Save');
    expect(el.items).toEqual([1]);
  });
});

import { afterEach, describe, expect, test } from 'vitest';
import { createApp, reactive } from '../src';
import { tick } from './utils';

// a wrapper whose focus and input events come from a light-DOM control, as
// an HTML web component has
class TestField extends HTMLElement {
  get control() {
    return this.querySelector('input')!;
  }
  get value() {
    return this.control.value;
  }
  set value(value: string) {
    this.control.value = value;
  }
}
customElements.define('test-field', TestField);

afterEach(() => document.body.replaceChildren());

const mountIn = (host: Element | ShadowRoot, markup: string, data: object) => {
  const root = document.createElement('div');
  root.innerHTML = markup;
  host.append(root);
  createApp(data).mount(root);
  return root;
};

const typeInto = async (input: HTMLInputElement, text: string) => {
  input.focus();
  for (const char of text) {
    input.value += char;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await tick();
  }
};

const compose = async (input: HTMLInputElement, text: string) => {
  input.focus();
  input.dispatchEvent(
    new CompositionEvent('compositionstart', { bubbles: true })
  );
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await tick();
};

const endComposition = async (input: HTMLInputElement) => {
  input.dispatchEvent(
    new CompositionEvent('compositionend', { bubbles: true })
  );
  await tick();
};

const roots: [string, () => Element | ShadowRoot][] = [
  ['in the document', () => document.body],
  [
    'inside a shadow root',
    () => {
      const host = document.createElement('div');
      document.body.append(host);
      return host.attachShadow({ mode: 'open' });
    },
  ],
];

describe.each(roots)('v-model on a wrapper element, %s', (_, getHost) => {
  test('.trim leaves a leading space the user typed', async () => {
    const state = reactive({ name: '' });
    const root = mountIn(
      getHost(),
      '<test-field v-model.trim="name"><input></test-field>',
      state
    );
    const input = root.querySelector('input')!;

    await typeInto(input, ' a');

    expect(input.value).toBe(' a');
    expect(state.name).toBe('a');
  });

  test('.trim leaves a space the user typed in a nested scope', async () => {
    const state = reactive({ name: '' });
    const root = mountIn(
      getHost(),
      '<div v-scope><test-field v-model.trim="name"><input></test-field></div>',
      state
    );
    const input = root.querySelector('input')!;

    await typeInto(input, 'a b');

    expect(input.value).toBe('a b');
    expect(state.name).toBe('a b');
  });

  test('.number leaves a leading decimal point the user typed', async () => {
    const state = reactive({ amount: '' as string | number });
    const root = mountIn(
      getHost(),
      '<test-field v-model.number="amount"><input></test-field>',
      state
    );
    const input = root.querySelector('input')!;

    await typeInto(input, '.5');

    expect(input.value).toBe('.5');
    expect(state.amount).toBe(0.5);
  });

  test('the model waits for an IME composition to end', async () => {
    const state = reactive({ word: '' });
    const root = mountIn(
      getHost(),
      '<test-field v-model="word"><input></test-field>',
      state
    );
    const input = root.querySelector('input')!;

    await compose(input, 'に');
    expect(state.word).toBe('');

    await endComposition(input);
    expect(state.word).toBe('に');
  });

  test('a plain input still waits for an IME composition to end', async () => {
    const state = reactive({ word: '' });
    const root = mountIn(getHost(), '<input v-model="word">', state);
    const input = root.querySelector('input')!;

    await compose(input, 'に');
    expect(state.word).toBe('');

    await endComposition(input);
    expect(state.word).toBe('に');
  });

  test('a plain input with .trim leaves a leading space the user typed', async () => {
    const state = reactive({ name: '' });
    const root = mountIn(getHost(), '<input v-model.trim="name">', state);
    const input = root.querySelector('input')!;

    await typeInto(input, ' a');

    expect(input.value).toBe(' a');
    expect(state.name).toBe('a');
  });

  test('an unfocused wrapper still follows the model', async () => {
    const state = reactive({ name: 'a' });
    const root = mountIn(
      getHost(),
      '<test-field v-model.trim="name"><input></test-field>',
      state
    );
    const input = root.querySelector('input')!;

    state.name = 'b';
    await tick();

    expect(input.value).toBe('b');
  });
});

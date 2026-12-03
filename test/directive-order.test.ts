import { afterEach, describe, expect, test } from 'vitest';
import { createApp, devtools } from '../src';
import { tick } from './utils';

// walk.ts runs v-model after the element's other bindings and before its
// v-on listeners, whatever the attribute order

afterEach(() => document.body.replaceChildren());

const mount = async (markup: string) => {
  document.body.innerHTML = markup;
  const app = createApp();
  app.mount(document.body.firstElementChild!);
  await tick();
  return document.body.firstElementChild!;
};

describe('v-model among the directives on one element', () => {
  test('runs after a :value written after it, so .fill seeds the bound value', async () => {
    const root = await mount(
      `<div v-scope="{ size: '' }"><input type="radio" v-model.fill="size" :value="'m'" checked></div>`
    );

    expect(devtools.getScope(root)!.size).toBe('m');
  });

  test('runs before an @input written before it, so the handler reads the new value', async () => {
    const root = await mount(
      `<div v-scope="{ text: '', seen: '' }"><input @input="seen = text" v-model="text"></div>`
    );
    const input = root.querySelector('input')!;

    input.value = 'typed';
    input.dispatchEvent(new Event('input'));

    expect(devtools.getScope(root)!.seen).toBe('typed');
  });
});

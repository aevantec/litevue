import { afterEach, describe, expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import { createApp, devtools, nextTick } from '../../src';
import { focus, mask, morph, morphPlugin } from '../../src/plugins';
import { tick } from '../utils';

// inside a shadow root, document.activeElement is the host, not the field

afterEach(() => document.body.replaceChildren());

type Host = { root: Document | ShadowRoot; mountPoint: () => Element };

const hosts: [string, () => Host][] = [
  [
    'in the document',
    () => ({ root: document, mountPoint: () => document.body }),
  ],
  [
    'inside a shadow root',
    () => {
      const host = document.createElement('div');
      document.body.append(host);
      const root = host.attachShadow({ mode: 'open' });
      return { root, mountPoint: () => root as unknown as Element };
    },
  ],
];

const mountIn = async (
  { mountPoint }: Host,
  markup: string,
  plugins: Parameters<ReturnType<typeof createApp>['use']>[0][]
) => {
  const el = document.createElement('div');
  el.innerHTML = markup;
  mountPoint().append(el);
  const app = createApp();
  plugins.forEach((plugin) => app.use(plugin));
  app.mount(el);
  await tick(5);
  return { el, app };
};

describe.each(hosts)('focus checks %s', (_, makeHost) => {
  test('v-mask keeps the caret where the user edited', async () => {
    const host = makeHost();
    const { el } = await mountIn(host, '<input v-mask="(999) 999-9999" />', [
      mask,
    ]);
    const input = el.querySelector('input')!;
    input.focus();
    input.value = '(555) 123-4567';
    input.dispatchEvent(new Event('input', { bubbles: true }));

    // backspace over the 3 at position 8
    input.value = '(555) 12-4567';
    input.setSelectionRange(8, 8);
    input.dispatchEvent(new Event('input', { bubbles: true }));

    expect(input.value).toBe('(555) 124-567');
    expect(input.selectionStart).toBe(8);
  });

  test('morph re-focuses a field it moved, with its caret', async () => {
    const host = makeHost();
    const { el } = await mountIn(
      host,
      '<ul id="r"><li id="a"><input id="ia"></li><li id="b"><input id="ib"></li><li id="c"><input id="ic"></li></ul>',
      [morphPlugin]
    );
    const input = el.querySelector('#ic') as HTMLInputElement;
    input.focus();
    input.value = 'half typed';
    input.setSelectionRange(4, 4);

    morph(
      el.querySelector('#r')!,
      '<ul id="r"><li id="c"><input id="ic"></li><li id="a"><input id="ia"></li><li id="b"><input id="ib"></li></ul>'
    );
    await tick(5);

    // morph moves c in front of a, which blurs it
    expect(el.querySelector('li:first-child input')).toBe(input);
    expect(host.root.activeElement).toBe(input);
    expect(input.selectionStart).toBe(4);
  });

  test('v-trap lets Tab move between fields inside it', async () => {
    const host = makeHost();
    const { el, app } = await mountIn(
      host,
      '<div v-scope="{ on: true }"><div v-trap="on"><button id="first">first</button><button id="second">second</button></div></div>',
      [focus]
    );
    await tick(5);
    const first = el.querySelector('#first') as HTMLElement;
    expect(host.root.activeElement).toBe(first);

    await userEvent.tab();

    expect(host.root.activeElement).toBe(el.querySelector('#second'));
    app.unmount();
  });

  test('v-trap gives focus back to the field that had it', async () => {
    const host = makeHost();
    const { el, app } = await mountIn(
      host,
      '<div v-scope="{ on: false }"><button id="opener">open</button><div v-trap="on"><button id="inside">inside</button></div></div>',
      [focus]
    );
    const opener = el.querySelector('#opener') as HTMLElement;
    const scope = devtools.getScope(opener)!;
    opener.focus();

    scope.on = true;
    await nextTick();
    await tick(5);
    expect(host.root.activeElement).toBe(el.querySelector('#inside'));

    scope.on = false;
    await nextTick();
    await tick(5);

    expect(host.root.activeElement).toBe(opener);
    app.unmount();
  });
});

// a component that rebuilds its shadow content whenever it is connected,
// and hands focus to its button through delegatesFocus
class TestRerender extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open', delegatesFocus: true });
  }
  connectedCallback() {
    this.rerender();
  }
  rerender() {
    this.shadowRoot!.innerHTML = '<button>inner</button>';
  }
}
customElements.define('test-rerender', TestRerender);

describe('a focused field its component replaced', () => {
  test('v-trap returns focus to the component when the field is gone', async () => {
    const { el, app } = await mountIn(
      hosts[0][1](),
      '<div v-scope="{ on: false }"><test-rerender id="opener"></test-rerender><div v-trap="on"><button id="inside">inside</button></div></div>',
      [focus]
    );
    const opener = el.querySelector('#opener') as TestRerender;
    const scope = devtools.getScope(opener)!;
    opener.shadowRoot!.querySelector('button')!.focus();

    scope.on = true;
    await nextTick();
    await tick(5);
    opener.rerender();
    scope.on = false;
    await nextTick();
    await tick(5);

    expect(document.activeElement).toBe(opener);
    expect(opener.shadowRoot!.activeElement).toBe(
      opener.shadowRoot!.querySelector('button')
    );
    app.unmount();
  });

  test('morph refocuses the component when moving it replaced the field', async () => {
    const { el } = await mountIn(
      hosts[0][1](),
      '<ul id="r"><li id="a">a</li><li id="b"><test-rerender></test-rerender></li></ul>',
      [morphPlugin]
    );
    const component = el.querySelector('test-rerender') as TestRerender;
    component.shadowRoot!.querySelector('button')!.focus();

    morph(
      el.querySelector('#r')!,
      '<ul id="r"><li id="b"><test-rerender></test-rerender></li><li id="a">a</li></ul>'
    );
    await tick(5);

    expect(el.querySelector('test-rerender')).toBe(component);
    expect(document.activeElement).toBe(component);
  });
});

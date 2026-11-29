import { afterEach, describe, expect, test } from 'vitest';
import { createApp } from '../src';
import { morph, morphPlugin } from '../src/plugins';
import { tick } from './utils';

// attributes the client adds after mount, which the server never sends

afterEach(() => {
  document.body.innerHTML = '';
});

const mount = async (html: string) => {
  document.body.innerHTML = html;
  createApp().use(morphPlugin).mount();
  await tick();
  return document.querySelector('#r')!;
};

describe('morph and an id the client set', () => {
  const FIELD = `<form id="r"><label>Email</label><input name="email"></form>`;

  test('keeps the next sibling when a live node has a client-set id', async () => {
    const r = await mount(FIELD);
    const label = r.querySelector('label')!;
    const input = r.querySelector('input')!;
    label.id = 'generated-1';
    input.value = 'typed';

    morph(r, FIELD);

    expect(r.querySelector('input')).toBe(input);
    expect(input.value).toBe('typed');
    expect(r.querySelector('label')).toBe(label);
  });

  test('matches the client-keyed node by position and follows the server', async () => {
    const r = await mount(FIELD);
    const label = r.querySelector('label')!;
    label.id = 'generated-1';

    morph(r, FIELD.replace('Email', 'Work email'));

    expect(r.querySelector('label')).toBe(label);
    expect(label.textContent).toBe('Work email');
    expect(label.hasAttribute('id')).toBe(false);
  });

  test('still drops a keyed node the server stopped sending before another tag', async () => {
    const r = await mount(
      `<div id="r"><p id="gone">old</p><span>kept</span></div>`
    );
    const span = r.querySelector('span')!;

    morph(r, `<div id="r"><span>kept</span></div>`);

    expect(r.querySelector('#gone')).toBeNull();
    expect(r.querySelector('span')).toBe(span);
  });

  test('a keyed list still moves and drops by key', async () => {
    const r = await mount(
      `<ul id="r"><li id="a">a</li><li id="b">b</li><li id="c">c</li></ul>`
    );
    const c = r.querySelector('#c');

    morph(r, `<ul id="r"><li id="c">c</li><li id="a">a</li></ul>`);

    expect([...r.children].map((li) => li.id)).toEqual(['c', 'a']);
    expect(r.querySelector('#c')).toBe(c);
  });
});

class TestMenu extends HTMLElement {
  static morphOwnedAttributes = ['data-state', 'popover'];
  connectedCallback() {
    this.setAttribute('data-state', 'closed');
    this.setAttribute('popover', 'manual');
  }
}
class TestPanel extends HTMLElement {
  static morphOwnedAttributes = ['*'];
  connectedCallback() {
    this.setAttribute('data-state', 'open');
    this.setAttribute('tabindex', '-1');
  }
}
class TestPlain extends HTMLElement {
  connectedCallback() {
    this.setAttribute('data-state', 'closed');
  }
}
customElements.define('test-menu', TestMenu);
customElements.define('test-panel', TestPanel);
customElements.define('test-plain', TestPlain);

describe('morph and attributes a custom element sets on itself', () => {
  test('keeps the attributes a static morphOwnedAttributes lists', async () => {
    const html = `<div id="r"><test-menu class="a"></test-menu></div>`;
    const r = await mount(html);
    const menu = r.querySelector('test-menu')!;

    morph(r, html.replace('class="a"', 'class="b"'));

    expect(menu.getAttribute('data-state')).toBe('closed');
    expect(menu.getAttribute('popover')).toBe('manual');
    expect(menu.className).toBe('b');
  });

  test('leaves a listed attribute alone even when the server sends it', async () => {
    const r = await mount(`<div id="r"><test-menu></test-menu></div>`);
    const menu = r.querySelector('test-menu')!;
    menu.setAttribute('data-state', 'open');

    morph(r, `<div id="r"><test-menu data-state="closed"></test-menu></div>`);

    expect(menu.getAttribute('data-state')).toBe('open');
  });

  test("'*' keeps every attribute the server does not send, and applies the ones it does", async () => {
    const r = await mount(
      `<div id="r"><test-panel title="a"></test-panel></div>`
    );
    const panel = r.querySelector('test-panel')!;

    morph(r, `<div id="r"><test-panel title="b"></test-panel></div>`);

    expect(panel.getAttribute('data-state')).toBe('open');
    expect(panel.getAttribute('tabindex')).toBe('-1');
    expect(panel.title).toBe('b');
  });

  test('without a declaration, the server still removes what it does not send', async () => {
    const html = `<div id="r"><test-plain></test-plain></div>`;
    const r = await mount(html);

    morph(r, html);

    expect(r.querySelector('test-plain')!.hasAttribute('data-state')).toBe(
      false
    );
  });
});

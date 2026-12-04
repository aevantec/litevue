import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, reactive } from '../src';
import { navigate } from '../src/plugins/navigate';
import { morphPlugin } from '../src/plugins/morph';
import { sleep, tick } from './utils';

/**
 * Partial-page navigation in jsdom: which clicks and submits are intercepted,
 * what a fetched page does to the live one, history, and every fallback to a
 * full load. Scroll and real focus are covered in test/browser/navigate.test.ts.
 */

const ORIGIN = location.origin;

const page = (title: string, body: string, head = '') =>
  `<!doctype html><html><head><title>${title}</title>${head}</head><body>${body}</body></html>`;

type Reply = {
  body: string;
  status?: number;
  type?: string;
  url?: string;
  cancel?: () => void;
};

let replies: Record<string, Reply>;
let current: { unmount(): void } | undefined;
let fetchMock: ReturnType<typeof vi.fn>;

const respond = (url: string, init?: RequestInit) => {
  const path = new URL(url, ORIGIN).pathname;
  const r = replies[path];
  if (!r) return Promise.reject(new TypeError('Failed to fetch'));
  if (init?.signal?.aborted) {
    return Promise.reject(new DOMException('Aborted', 'AbortError'));
  }
  return Promise.resolve({
    ok: (r.status ?? 200) < 300,
    status: r.status ?? 200,
    // like real fetch, the response URL never carries the fragment
    url: (r.url ?? new URL(url, ORIGIN).href).split('#')[0],
    redirected: r.url != null,
    headers: new Headers({
      'content-type': r.type ?? 'text/html; charset=utf-8',
    }),
    text: () => Promise.resolve(r.body),
    body: { cancel: r.cancel ?? (() => Promise.resolve()) },
  });
};

const settle = async () => {
  await sleep(0);
  await tick();
};

const start = async (body: string, options = {}, data?: object) => {
  document.head.innerHTML = '<title>Home</title>';
  document.body.innerHTML = body;
  const app = createApp(data).use(morphPlugin).use(navigate, options);
  app.mount();
  current = app;
  await tick();
  return app;
};

const click = (el: Element, init: MouseEventInit = {}) => {
  const e = new MouseEvent('click', {
    bubbles: true,
    cancelable: true,
    button: 0,
    ...init,
  });
  el.dispatchEvent(e);
  return e;
};

// runs after the plugin's document listeners, so jsdom never tries to
// navigate or submit for real; a button click must still reach its form
const stopBrowser = (e: Event) =>
  (e.type === 'submit' || (e.target as Element).closest('a')) &&
  e.preventDefault();

beforeEach(() => {
  addEventListener('click', stopBrowser);
  addEventListener('submit', stopBrowser);
  history.replaceState(null, '', '/');
  replies = {};
  fetchMock = vi.fn(respond);
  vi.stubGlobal('fetch', fetchMock);
  window.scrollTo = vi.fn();
});

afterEach(() => {
  // a full unmount runs the plugin's teardown, so no listener outlives its test
  current?.unmount();
  current = undefined;
  // a page with no v-scope mounts <html> itself, which outlives the test and
  // would hand the next test's morph a dead scope
  delete (document.documentElement as any).__ctx;
  removeEventListener('click', stopBrowser);
  removeEventListener('submit', stopBrowser);
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('navigate: links', () => {
  test('leaves a link inside SVG to the browser', async () => {
    await start('<svg><a href="/x"><text>x</text></a></svg><main></main>');

    click(document.querySelector('text')!);
    await settle();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('fetches a same-origin link, morphs the body and pushes the URL', async () => {
    replies['/about'] = {
      body: page(
        'About',
        '<nav><a href="/">Home</a></nav><main>About us</main>'
      ),
    };
    await start('<nav><a href="/about">About</a></nav><main>Welcome</main>');

    click(document.querySelector('a')!);
    await settle();

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(document.querySelector('main')!.textContent).toBe('About us');
    expect(document.title).toBe('About');
    expect(location.pathname).toBe('/about');
  });

  test('keeps a matching scope and its state across pages', async () => {
    replies['/about'] = {
      body: page(
        'About',
        `<aside id="side" v-scope="{ open: false }"><b v-show="open">menu</b></aside>
         <a href="/">Home</a>`
      ),
    };
    await start(
      `<aside id="side" v-scope="{ open: false }"><b v-show="open">menu</b>
         <button @click="open = true">open</button></aside>
       <a href="/about">About</a>`
    );
    const side = document.querySelector('#side')!;
    (side.querySelector('button') as HTMLElement).click();
    await tick();

    click(document.querySelector('a[href="/about"]')!);
    await settle();

    expect(document.querySelector('#side')).toBe(side);
    expect((side.querySelector('b') as HTMLElement).style.display).toBe('');
  });

  // the fetched page loses these, so the live page must too, or every
  // unkeyed element after one is compared with the wrong one
  test.each([
    ['a noscript', '<noscript><iframe src="about:blank"></iframe></noscript>'],
    ['an inline script', '<script>window.__ran = 1</script>'],
  ])('keeps an unkeyed scope after %s and its state', async (_, lead) => {
    const side = `<aside v-scope="{ open: false }"><b v-show="open">menu</b>
        <button @click="open = true">open</button></aside>`;
    replies['/about'] = {
      body: page('About', `${lead}${side}<a href="/">Home</a>`),
    };
    await start(`${side}<a href="/about">About</a>`);
    // as a browser leaves them: the script ran, the noscript holds text
    const live = document.createElement('div');
    live.innerHTML = lead;
    const ns = live.querySelector('noscript');
    if (ns) ns.textContent = ns.innerHTML;
    document.body.prepend(live.firstChild!);
    const aside = document.querySelector('aside')!;
    aside.querySelector('button')!.click();
    await tick();

    click(document.querySelector('a[href="/about"]')!);
    await settle();

    expect(location.pathname).toBe('/about');
    expect(document.querySelector('aside')).toBe(aside);
    expect(aside.querySelector('b')!.style.display).toBe('');
    expect(document.querySelector('iframe,script')).toBeNull();
  });

  test('mounts a scope root the new page adds', async () => {
    replies['/count'] = {
      body: page(
        'Count',
        `<nav id="nav" v-scope><a href="/">Home</a></nav>
         <section id="counter" v-scope="{ n: 1 }">
           <button @click="n++">+</button><b>{{ n }}</b>
         </section>`
      ),
    };
    // a page-level root, so <html> is not mounted as one
    await start('<nav id="nav" v-scope><a href="/count">Count</a></nav>');

    click(document.querySelector('a')!);
    await settle();
    document.querySelector('button')!.click();
    await tick();

    expect(document.querySelector('b')!.textContent).toBe('2');
  });

  test('replaces a page root with another without a warning', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    replies['/two'] = {
      body: page(
        'Two',
        '<main id="page-two" v-scope="{ n: 2 }">{{ n }}</main><a href="/">One</a>'
      ),
    };
    await start(
      '<main id="page-one" v-scope="{ n: 1 }">{{ n }}</main><a href="/two">Two</a>'
    );

    click(document.querySelector('a')!);
    await settle();

    expect(document.querySelector('main')!.textContent).toBe('2');
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  test('stops the effects of a scope root the new page removes', async () => {
    const shared = reactive({ n: 0 });
    let runs = 0;
    replies['/bare'] = { body: page('Bare', '<a href="/">Home</a>') };
    await start(
      `<a href="/bare">Bare</a>
       <section id="watcher" v-scope v-effect="shared.n, hit()"></section>`,
      {},
      { shared, hit: () => runs++ }
    );
    shared.n++;
    await tick();
    const before = runs;
    expect(before).toBe(2); // the effect is live before navigating

    click(document.querySelector('a')!);
    await settle();
    shared.n++;
    await tick();

    expect(document.querySelector('#watcher')).toBeNull();
    expect(runs).toBe(before);
  });

  // a teleport into the morphed target sits where no server markup matches it;
  // it goes only with the markup it was written in
  test.each([
    [
      'keeps a body teleport from a region both pages share',
      '<main>B</main>',
      1,
    ],
    ['removes it with a region the new page drops', '', 0],
  ])('%s', async (_, keep, count) => {
    const layout = `<a href="/b">B</a><aside id="player" v-scope="{ n: 1 }"><div class="mini" v-teleport="body">{{ n }}</div></aside>`;
    replies['/b'] = {
      body: page(
        'B',
        count ? layout + keep : '<a href="/">A</a><main>B</main>'
      ),
    };
    await start(layout + '<main>A</main>');
    const mini = document.querySelector('.mini')!;

    click(document.querySelector('a')!);
    await settle();

    expect(document.querySelector('main')!.textContent).toBe('B');
    expect(document.querySelectorAll('.mini').length).toBe(count);
    if (count) {
      expect(document.querySelector('.mini')).toBe(mini);
      (document.querySelector('#player') as any).__ctx.scope.n = 2;
      await tick();
      expect(mini.textContent).toBe('2');
    }
  });

  test('never inserts a script from the fetched page', async () => {
    replies['/s'] = {
      body: page('S', '<main>S</main><script>window.__ran = true</script>'),
    };
    await start('<a href="/s">S</a><main>Home</main>');

    click(document.querySelector('a')!);
    await settle();

    expect(document.querySelector('script')).toBeNull();
    expect(document.querySelector('main')!.textContent).toBe('S');
  });

  test('keeps a data island and drops every script a browser would run', async () => {
    const island = (n: number) =>
      `<script type="application/json" id="data">{"n":${n}}</script>`;
    replies['/s'] = {
      body: page(
        'S',
        `<main>S</main>${island(2)}<script type="module">1</script>
         <script type=" Text/JavaScript ">2</script><script type="">3</script>`
      ),
    };
    await start(`<a href="/s">S</a><main>Home</main>${island(1)}`);
    const live = document.getElementById('data');

    click(document.querySelector('a')!);
    await settle();

    expect(document.querySelectorAll('script')).toHaveLength(1);
    expect(document.getElementById('data')).toBe(live);
    expect(JSON.parse(live!.textContent!)).toEqual({ n: 2 });
  });

  test("keeps the layout's unkeyed scope after a page root with its own id", async () => {
    const footer = `<footer v-scope="{ open: false }"><button @click="open = !open">t</button><b v-show="open">more</b></footer>`;
    replies['/b'] = {
      body: page(
        'B',
        `<a href="/b">b</a><main id="page-b" v-scope="{ n: 2 }">{{ n }}</main>${footer}`
      ),
    };
    await start(
      `<a href="/b">b</a><main id="page-a" v-scope="{ n: 1 }">{{ n }}</main>${footer}`
    );
    const live = document.querySelector('footer')!;
    live.querySelector('button')!.click();
    await tick();

    click(document.querySelector('a')!);
    await settle();

    expect(document.querySelector('main')!.id).toBe('page-b');
    expect(document.querySelector('main')!.textContent).toBe('2');
    expect(document.querySelectorAll('main')).toHaveLength(1);
    expect(document.querySelector('footer')).toBe(live);
    expect(live.querySelector('b')!.style.display).toBe('');
  });

  test('morphs only the target when one is given', async () => {
    replies['/two'] = {
      body: page(
        'Two',
        '<header>New header</header><main id="main">Two</main>'
      ),
    };
    await start(
      '<header>Old header <a href="/two">Two</a></header><main id="main">One</main>',
      { target: '#main' }
    );

    click(document.querySelector('a')!);
    await settle();

    expect(document.querySelector('main')!.textContent).toBe('Two');
    expect(document.querySelector('header')!.textContent).toContain(
      'Old header'
    );
  });

  test('moves focus to the target and announces the new title', async () => {
    replies['/two'] = {
      body: page('Page two', '<main id="main">Two</main>'),
    };
    await start('<a href="/two">Two</a><main id="main">One</main>', {
      target: '#main',
    });

    click(document.querySelector('a')!);
    await settle();

    const main = document.querySelector('#main') as HTMLElement;
    expect(document.activeElement).toBe(main);
    expect(main.getAttribute('tabindex')).toBe('-1');
    expect(document.querySelector('[aria-live]')!.textContent).toBe('Page two');
  });

  test('focuses an autofocus field in the new content', async () => {
    replies['/find'] = {
      body: page('Find', '<main id="main"><input id="q" autofocus></main>'),
    };
    await start('<a href="/find">Find</a><main id="main">One</main>', {
      target: '#main',
    });

    click(document.querySelector('a')!);
    await settle();

    expect(document.activeElement).toBe(document.querySelector('#q'));
  });

  test.each([
    ['the first heading', '<main id="main"><h1> Orders </h1></main>', 'Orders'],
    ['the path', '<main id="main">no heading</main>', '/untitled'],
  ])('announces %s when the page has no title', async (_, body, said) => {
    replies['/untitled'] = {
      body: `<!doctype html><html><head><title></title></head><body>${body}</body></html>`,
    };
    await start('<a href="/untitled">Untitled</a><main id="main">One</main>', {
      target: '#main',
    });

    click(document.querySelector('a')!);
    await settle();

    expect(document.querySelector('[aria-live]')!.textContent).toBe(said);
  });

  test('scrolls to the top, or to the hash target', async () => {
    replies['/two'] = {
      body: page('Two', '<main>Two<h2 id="part">Part</h2></main>'),
    };
    await start(
      '<a href="/two">Two</a><a href="/two#part">Part</a><main></main>'
    );
    const into = vi.fn();
    Element.prototype.scrollIntoView = into;

    click(document.querySelector('a')!);
    await settle();
    expect(window.scrollTo).toHaveBeenLastCalledWith(0, 0);

    history.replaceState(null, '', '/');
    document.body.insertAdjacentHTML(
      'afterbegin',
      '<a id="p" href="/two#part">Part</a>'
    );
    click(document.querySelector('#p')!);
    await settle();
    expect(into).toHaveBeenCalled();
  });

  // the URL carries the id percent-encoded, as #caf%C3%A9
  test('scrolls to a hash target whose id is not ASCII', async () => {
    replies['/two'] = {
      body: page('Two', '<main>Two<h2 id="café">Café</h2></main>'),
    };
    await start('<a href="/two#café">Café</a><main></main>');
    const into = vi.fn();
    Element.prototype.scrollIntoView = into;

    click(document.querySelector('a')!);
    await settle();

    expect(into).toHaveBeenCalled();
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  test.each([
    ['a modifier key', '<a href="/x">x</a>', { metaKey: true }],
    ['ctrl', '<a href="/x">x</a>', { ctrlKey: true }],
    ['a middle click', '<a href="/x">x</a>', { button: 1 }],
    ['target=_blank', '<a href="/x" target="_blank">x</a>', {}],
    ['download', '<a href="/x" download>x</a>', {}],
    ['another origin', '<a href="https://example.com/x">x</a>', {}],
    ['a hash on this page', '<a href="#top">x</a>', {}],
    [
      'an opted-out region',
      '<div data-navigate="false"><a href="/x">x</a></div>',
      {},
    ],
  ])('leaves %s to the browser', async (_, html, init) => {
    await start(html);

    click(document.querySelector('a')!, init);
    await settle();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('leaves a click another handler already handled', async () => {
    await start('<a href="/x">x</a>');
    const a = document.querySelector('a')!;
    a.addEventListener('click', (e) => e.preventDefault());

    click(a);
    await settle();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('aborts a navigation still in flight when another starts', async () => {
    replies['/a'] = { body: page('A', '<main>A</main>') };
    replies['/b'] = { body: page('B', '<main>B</main>') };
    await start('<a href="/a">A</a><a href="/b">B</a><main></main>');
    const [a, b] = document.querySelectorAll('a');

    click(a);
    click(b);
    await settle();

    const first = fetchMock.mock.calls[0][1] as RequestInit;
    expect(first.signal!.aborted).toBe(true);
    expect(document.querySelector('main')!.textContent).toBe('B');
    expect(location.pathname).toBe('/b');
  });

  test('a navigation waiting on its view transition never overtakes a newer one', async () => {
    replies['/a'] = { body: page('A', '<main>A</main>') };
    replies['/b'] = { body: page('B', '<main>B</main>') };
    const queued: (() => void)[] = [];
    (document as any).startViewTransition = (run: () => void) => {
      queued.push(run);
    };
    await start('<a href="/a">A</a><a href="/b">B</a><main></main>', {
      transition: true,
    });
    const after = vi.fn();
    document.addEventListener('navigate:after', after);
    const [a, b] = document.querySelectorAll('a');

    click(a);
    await settle();
    click(b);
    await settle();
    queued.forEach((run) => run());

    expect(document.querySelector('main')!.textContent).toBe('B');
    expect(location.pathname).toBe('/b');
    expect(after).toHaveBeenCalledOnce();
    document.removeEventListener('navigate:after', after);
    delete (document as any).startViewTransition;
  });

  test('leaves a link to "#" to the browser', async () => {
    replies['/'] = {
      body: page('Home', '<a href="#">top</a><main>Home</main>'),
    };
    await start('<a href="#">top</a><main>Home</main>');

    click(document.querySelector('a')!);
    await settle();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('stops intercepting once the app unmounts', async () => {
    const app = await start('<a href="/x">x</a>');
    app.unmount();

    click(document.querySelector('a')!);
    await settle();

    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('navigate: events', () => {
  test('cancelling navigate:before keeps a link on the current page', async () => {
    await start('<a href="/two">Two</a><main>One</main>');
    const cancel = (e: Event) => e.preventDefault();
    document.addEventListener('navigate:before', cancel);

    const e = click(document.querySelector('a')!);
    await settle();
    document.removeEventListener('navigate:before', cancel);

    // the browser does not follow it either
    expect(e.defaultPrevented).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(location.pathname).toBe('/');
  });

  test('back and forward cannot be cancelled: the URL has already changed', async () => {
    replies['/'] = {
      body: page('Home', '<a href="/two">Two</a><main>Home</main>'),
    };
    replies['/two'] = {
      body: page('Two', '<a href="/">Home</a><main>Two</main>'),
    };
    await start('<a href="/two">Two</a><main>Home</main>');
    click(document.querySelector('a')!);
    await settle();
    const seen: boolean[] = [];
    const cancel = (e: Event) => {
      seen.push(e.cancelable);
      e.preventDefault();
    };
    document.addEventListener('navigate:before', cancel);

    history.replaceState(history.state, '', '/');
    window.dispatchEvent(new PopStateEvent('popstate', { state: { y: 0 } }));
    await settle();
    document.removeEventListener('navigate:before', cancel);

    expect(seen).toEqual([false]);
    expect(document.querySelector('main')!.textContent).toBe('Home');
  });

  // a scroll position y, even 0, is what marks a history traversal; an entry
  // the plugin never saved one on is still a traversal
  test('back to an entry with no saved state cannot be cancelled either', async () => {
    replies['/'] = {
      body: page('Home', '<a href="/two">Two</a><main>Home</main>'),
    };
    replies['/two'] = {
      body: page('Two', '<a href="/">Home</a><main>Two</main>'),
    };
    await start('<a href="/two">Two</a><main>Home</main>');
    click(document.querySelector('a')!);
    await settle();
    const seen: boolean[] = [];
    const cancel = (e: Event) => {
      seen.push(e.cancelable);
      e.preventDefault();
    };
    document.addEventListener('navigate:before', cancel);

    history.replaceState(null, '', '/');
    window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
    await settle();
    document.removeEventListener('navigate:before', cancel);

    expect(seen).toEqual([false]);
    expect(document.querySelector('main')!.textContent).toBe('Home');
  });

  test('navigate:before can cancel; navigate:after reports the URL', async () => {
    replies['/two'] = { body: page('Two', '<main>Two</main>') };
    await start('<a href="/two">Two</a><main></main>');
    const after = vi.fn();
    document.addEventListener('navigate:after', after);
    const cancel = (e: Event) => e.preventDefault();
    document.addEventListener('navigate:before', cancel);

    click(document.querySelector('a')!);
    await settle();
    expect(fetchMock).not.toHaveBeenCalled();

    document.removeEventListener('navigate:before', cancel);
    click(document.querySelector('a')!);
    await settle();
    expect((after.mock.calls[0][0] as CustomEvent).detail.url).toBe(
      ORIGIN + '/two'
    );
    document.removeEventListener('navigate:after', after);
  });
});

describe('navigate: forms', () => {
  test("new scopes see the new page's URL", async () => {
    replies['/search'] = {
      body: page(
        'Search',
        '<main id="results" v-scope><b v-text="location.search"></b></main>'
      ),
    };
    await start(
      `<form id="f" v-scope action="/search"><input name="q" value="cats"><button>Go</button></form>`
    );

    document.querySelector('button')!.click();
    await settle();

    expect(document.querySelector('b')!.textContent).toBe('?q=cats');
  });

  test('submits a GET form as a query string', async () => {
    replies['/search'] = { body: page('Search', '<main>results</main>') };
    await start(
      `<form action="/search"><input name="q" value="cats"><button>Go</button></form><main></main>`
    );

    document.querySelector('button')!.click();
    await settle();

    expect(String(fetchMock.mock.calls[0][0])).toBe(ORIGIN + '/search?q=cats');
    expect(location.pathname + location.search).toBe('/search?q=cats');
  });

  test('posts a POST form and follows the redirect', async () => {
    replies['/save'] = {
      body: page('Saved', '<main>saved</main>'),
      url: ORIGIN + '/done',
    };
    await start(
      `<form action="/save" method="post"><input name="t" value="x"><button>Save</button></form><main></main>`
    );

    document.querySelector('button')!.click();
    await settle();

    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe('POST');
    // url-encoded, as the browser sends a form without an enctype
    expect(init.body).toBeInstanceOf(URLSearchParams);
    expect((init.body as URLSearchParams).get('t')).toBe('x');
    expect(location.pathname).toBe('/done');
    expect(document.querySelector('main')!.textContent).toBe('saved');
  });

  test('resolves a relative action against the base URL', async () => {
    replies['/app/save'] = { body: page('Saved', '<main>saved</main>') };
    await start(
      `<form action="save" method="post"><button>Save</button></form><main></main>`
    );
    document.head.insertAdjacentHTML('beforeend', '<base href="/app/">');

    document.querySelector('button')!.click();
    await settle();

    expect(fetchMock.mock.calls[0][0]).toBe(ORIGIN + '/app/save');
    expect(document.querySelector('main')!.textContent).toBe('saved');
    document.querySelector('base')!.remove();
  });

  test('ignores a second POST from a form whose first is still in flight', async () => {
    replies['/save'] = { body: page('Saved', '<main>saved</main>') };
    await start(
      `<form action="/save" method="post"><button>Save</button></form><main></main>`
    );
    const button = document.querySelector('button')!;

    button.click();
    button.click();
    await settle();
    const posts = () =>
      fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST').length;
    expect(posts()).toBe(1);

    // once the first settles, a form can post again
    document.body.insertAdjacentHTML(
      'afterbegin',
      '<form id="again" action="/save" method="post"><button>Again</button></form>'
    );
    (document.querySelector('#again button') as HTMLElement).click();
    await settle();
    expect(posts()).toBe(2);
  });

  test('a GET form submitted again restarts with the newer query', async () => {
    replies['/search'] = { body: page('Search', '<main>results</main>') };
    await start(
      `<form action="/search"><input name="q" value="ca"><button>Go</button></form><main></main>`
    );
    const input = document.querySelector('input')!;

    document.querySelector('button')!.click();
    input.value = 'cats';
    document.querySelector('button')!.click();
    await settle();

    expect(location.search).toBe('?q=cats');
  });

  test('renders a 422 in place without changing the URL', async () => {
    replies['/save'] = {
      status: 422,
      body: page('Fix errors', '<main>name is required</main>'),
    };
    await start(
      `<form action="/save" method="post"><button>Save</button></form><main></main>`
    );

    document.querySelector('button')!.click();
    await settle();

    expect(document.querySelector('main')!.textContent).toBe(
      'name is required'
    );
    expect(location.pathname).toBe('/');
  });

  // after a 307 or 308 the target answered the POST itself, as a full load
  // would show it; reloading the target with a GET would lose the errors
  test('renders the errors a redirected POST was answered with', async () => {
    replies['/contact'] = {
      status: 422,
      url: ORIGIN + '/contact/',
      body: page('Fix errors', '<main>name is required</main>'),
    };
    await start(
      `<form action="/contact" method="post"><button>Send</button></form><main></main>`
    );

    document.querySelector('button')!.click();
    await settle();

    expect(document.querySelector('main')!.textContent).toBe(
      'name is required'
    );
    expect(location.pathname).toBe('/');
  });

  test('renders an error page a redirected POST led to', async () => {
    replies['/save'] = {
      status: 404,
      url: ORIGIN + '/gone',
      body: page('Gone', '<main>gone</main>'),
    };
    await start(
      `<form action="/save" method="post"><button>Save</button></form><main>Form</main>`
    );

    document.querySelector('button')!.click();
    await settle();

    expect(document.querySelector('main')!.textContent).toBe('gone');
    expect(location.pathname).toBe('/');
  });

  const commentForm = `<form action="/comments" method="post"><input name="c"><button>Post</button></form><main></main>`;

  test('a POST redirected back to the same page clears what was submitted', async () => {
    replies['/comments'] = {
      body: page('Comments', commentForm.replace('<main>', '<main>posted')),
      url: ORIGIN + '/',
    };
    await start(commentForm);
    const input = document.querySelector('input')!;
    input.value = 'a comment';
    input.focus();

    document.querySelector('button')!.click();
    await settle();

    expect(document.querySelector('main')!.textContent).toBe('posted');
    expect(input.value).toBe('');
  });

  test('a 422 keeps the typed text and the focus', async () => {
    replies['/comments'] = {
      status: 422,
      body: page('Comments', commentForm.replace('<main>', '<main>too short')),
    };
    await start(commentForm);
    const input = document.querySelector('input')!;
    input.value = 'hi';
    input.focus();

    document.querySelector('button')!.click();
    await settle();

    expect(document.querySelector('main')!.textContent).toBe('too short');
    expect(input.value).toBe('hi');
    expect(document.activeElement).toBe(input);
  });

  test('a field on the next page does not inherit text from one in its position', async () => {
    replies['/next'] = {
      body: page('Next', '<a href="/next">next</a><input name="other">'),
    };
    await start('<a href="/next">next</a><input name="q">');
    document.querySelector('input')!.value = 'typed';

    click(document.querySelector('a')!);
    await settle();

    expect(document.querySelector('input')!.name).toBe('other');
    expect(document.querySelector('input')!.value).toBe('');
  });

  test('a v-model field keeps its state after a successful POST', async () => {
    const form = `<form v-scope="{ c: 'draft' }" action="/comments" method="post"><input name="c" v-model="c"><button>Post</button></form>`;
    replies['/comments'] = { body: page('Comments', form), url: ORIGIN + '/' };
    await start(form);
    const input = document.querySelector('input')!;
    input.value = 'edited';
    input.dispatchEvent(new Event('input'));

    document.querySelector('button')!.click();
    await settle();

    expect(input.value).toBe('edited');
  });

  test('posts a multipart form as FormData', async () => {
    replies['/save'] = { body: page('Saved', '<main>saved</main>') };
    await start(
      `<form action="/save" method="post" enctype="multipart/form-data"><input name="t" value="x"><button>Save</button></form><main></main>`
    );

    document.querySelector('button')!.click();
    await settle();

    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.body).toBeInstanceOf(FormData);
    expect((init.body as FormData).get('t')).toBe('x');
  });

  test('a GET form sends a file input as its file name', async () => {
    replies['/search'] = { body: page('Search', '<main>results</main>') };
    await start(
      `<form action="/search"><input type="file" name="f"><input name="q" value="cats"><button>Go</button></form><main></main>`
    );

    document.querySelector('button')!.click();
    await settle();

    expect(String(fetchMock.mock.calls[0][0])).toBe(
      ORIGIN + '/search?f=&q=cats'
    );
  });

  test('leaves a text/plain form to the browser', async () => {
    await start(
      `<form action="/a" method="post" enctype="text/plain"><button id="a">a</button></form>
       <form action="/b" method="post"><button id="b" formenctype="text/plain">b</button></form>`
    );
    for (const id of ['#a', '#b']) {
      (document.querySelector(id) as HTMLElement).click();
    }
    await settle();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  // enctype values are case-insensitive in HTML
  test('reads an enctype written in upper case', async () => {
    replies['/save'] = { body: page('Saved', '<main>saved</main>') };
    await start(
      `<form action="/save" method="post" enctype="Multipart/Form-Data"><input name="t" value="x"><button id="a">a</button></form>
       <form action="/b" method="post" enctype="TEXT/PLAIN"><button id="b">b</button></form><main></main>`
    );
    for (const id of ['#a', '#b']) {
      (document.querySelector(id) as HTMLElement).click();
    }
    await settle();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.body).toBeInstanceOf(FormData);
  });

  test('leaves a form with a target or a dialog method to the browser', async () => {
    await start(
      `<form action="/x" target="_blank"><button id="a">a</button></form>
       <form method="dialog"><button id="b">b</button></form>`
    );
    for (const id of ['#a', '#b']) {
      (document.querySelector(id) as HTMLElement).click();
    }
    await settle();

    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('navigate: loading state', () => {
  // keeps the next fetch pending until release() is called
  const hold = () => {
    let release!: () => void;
    fetchMock.mockImplementationOnce(
      (url: string, init?: RequestInit) =>
        new Promise((r) => (release = () => r(respond(url, init))))
    );
    return () => release();
  };
  const html = document.documentElement;

  test('marks the document busy while a navigation is in flight', async () => {
    replies['/two'] = { body: page('Two', '<main>two</main>') };
    await start('<a href="/two">two</a><main>one</main>');
    const release = hold();

    click(document.querySelector('a')!);
    await settle();
    expect(html.getAttribute('aria-busy')).toBe('true');

    release();
    await settle();
    expect(html.hasAttribute('aria-busy')).toBe(false);
    expect(document.querySelector('main')!.textContent).toBe('two');
  });

  test('stays busy until a view transition puts the page in place', async () => {
    let run!: () => void;
    (document as any).startViewTransition = (cb: () => void) => (run = cb);
    replies['/two'] = { body: page('Two', '<main>two</main>') };
    await start('<a href="/two">two</a><main>one</main>', { transition: true });

    click(document.querySelector('a')!);
    await settle();
    expect(html.getAttribute('aria-busy')).toBe('true');

    run();
    expect(html.hasAttribute('aria-busy')).toBe(false);
    expect(document.querySelector('main')!.textContent).toBe('two');
    delete (document as any).startViewTransition;
  });

  test('marks the submitting form busy too', async () => {
    replies['/save'] = { body: page('Saved', '<main>saved</main>') };
    await start(
      `<form action="/save" method="post"><button>Save</button></form><main></main>`
    );
    const form = document.querySelector('form')!;
    const release = hold();

    document.querySelector('button')!.click();
    await settle();
    expect(form.getAttribute('aria-busy')).toBe('true');

    release();
    await settle();
    expect(form.hasAttribute('aria-busy')).toBe(false);
    expect(html.hasAttribute('aria-busy')).toBe(false);
  });

  test('clears the busy state when a navigation fails', async () => {
    await start(
      `<form action="/missing" method="post"><button>Save</button></form><main></main>`
    );
    const errors: Event[] = [];
    document.addEventListener('navigate:error', (e) => errors.push(e));

    document.querySelector('button')!.click();
    await settle();

    expect(errors).toHaveLength(1);
    expect(html.hasAttribute('aria-busy')).toBe(false);
    expect(document.querySelector('form')!.hasAttribute('aria-busy')).toBe(
      false
    );
  });

  test('stays busy until the newer of two navigations finishes', async () => {
    replies['/a'] = { body: page('A', '<main>a</main>') };
    replies['/b'] = { body: page('B', '<main>b</main>') };
    await start(
      '<a id="a" href="/a">a</a><a id="b" href="/b">b</a><main></main>'
    );
    hold();
    const releaseB = hold();

    click(document.querySelector('#a')!);
    click(document.querySelector('#b')!);
    await settle();
    // the first was cancelled; the second still holds the page busy
    expect(html.getAttribute('aria-busy')).toBe('true');

    releaseB();
    await settle();
    expect(html.hasAttribute('aria-busy')).toBe(false);
  });

  test('a cancelled navigate:before leaves nothing busy', async () => {
    await start('<a href="/two">two</a><main></main>');
    const cancel = (e: Event) => e.preventDefault();
    document.addEventListener('navigate:before', cancel);

    click(document.querySelector('a')!);
    await settle();
    document.removeEventListener('navigate:before', cancel);

    expect(html.hasAttribute('aria-busy')).toBe(false);
  });

  test('unmounting clears the busy state', async () => {
    replies['/two'] = { body: page('Two', '<main>two</main>') };
    const app = await start('<a href="/two">two</a><main>one</main>');
    hold();

    click(document.querySelector('a')!);
    await settle();
    app.unmount();
    current = undefined;

    expect(html.hasAttribute('aria-busy')).toBe(false);
  });
});

describe('navigate: prefetch', () => {
  const PAUSE = 120;
  const fire = (el: Element, type: string) =>
    el.dispatchEvent(new MouseEvent(type, { bubbles: true }));
  const purposes = () =>
    fetchMock.mock.calls.map(
      ([, init]) => (init?.headers as any)?.['X-Sec-Purpose'] ?? 'navigate'
    );

  test('is off unless asked for', async () => {
    replies['/two'] = { body: page('Two', '<main>two</main>') };
    await start('<a href="/two">two</a><main></main>');

    fire(document.querySelector('a')!, 'pointerover');
    await sleep(PAUSE);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('hovering a link fetches it, and a click uses that response', async () => {
    replies['/two'] = { body: page('Two', '<main>two</main>') };
    await start('<a href="/two">two</a><main></main>', { prefetch: true });
    const a = document.querySelector('a')!;

    fire(a, 'pointerover');
    await sleep(PAUSE);
    expect(purposes()).toEqual(['prefetch']);

    click(a);
    await settle();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(document.querySelector('main')!.textContent).toBe('two');
  });

  test('leaving before the pause fetches nothing', async () => {
    await start('<a href="/two">two</a><main></main>', { prefetch: true });
    const a = document.querySelector('a')!;

    fire(a, 'pointerover');
    fire(a, 'pointerout');
    await sleep(PAUSE);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('pointerdown and keyboard focus prefetch too', async () => {
    replies['/a'] = { body: page('A', '<main>a</main>') };
    replies['/b'] = { body: page('B', '<main>b</main>') };
    await start(
      '<a id="a" href="/a">a</a><a id="b" href="/b">b</a><main></main>',
      {
        prefetch: true,
      }
    );

    fire(document.querySelector('#a')!, 'pointerdown');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    (document.querySelector('#b') as HTMLElement).focus();
    await sleep(PAUSE);

    expect(fetchMock.mock.calls.map(([url]) => new URL(url).pathname)).toEqual([
      '/a',
      '/b',
    ]);
  });

  test('a press with another button or a modifier key does not prefetch', async () => {
    await start('<a href="/two">two</a><main></main>', { prefetch: true });
    const a = document.querySelector('a')!;

    for (const init of [{ button: 2 }, { button: 1 }, { ctrlKey: true }]) {
      a.dispatchEvent(
        new MouseEvent('pointerdown', { bubbles: true, ...init })
      );
    }

    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('skips links a click would leave to the browser, and the current page', async () => {
    await start(
      `<a href="/off" data-navigate="false">off</a>
       <a href="/file.csv" download>file</a>
       <a href="https://example.com/x">away</a>
       <a href="/x" target="_blank">tab</a>
       <a href="#top">top</a>
       <a href="/">here</a><main></main>`,
      { prefetch: true }
    );

    document.querySelectorAll('a').forEach((a) => fire(a, 'pointerdown'));
    await sleep(PAUSE);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('a click on another link fetches its own page', async () => {
    replies['/a'] = { body: page('A', '<main>a</main>') };
    replies['/b'] = { body: page('B', '<main>b</main>') };
    await start(
      '<a id="a" href="/a">a</a><a id="b" href="/b">b</a><main></main>',
      {
        prefetch: true,
      }
    );

    fire(document.querySelector('#a')!, 'pointerdown');
    click(document.querySelector('#b')!);
    await settle();

    expect(purposes()).toEqual(['prefetch', 'navigate']);
    expect(document.querySelector('main')!.textContent).toBe('b');
  });

  test('a prefetch older than ten seconds is fetched again', async () => {
    replies['/two'] = { body: page('Two', '<main>two</main>') };
    await start('<a href="/two">two</a><main></main>', { prefetch: true });
    const now = vi.spyOn(Date, 'now');
    now.mockReturnValue(1_000);
    fire(document.querySelector('a')!, 'pointerdown');

    now.mockReturnValue(12_000);
    click(document.querySelector('a')!);
    await settle();
    now.mockRestore();

    expect(purposes()).toEqual(['prefetch', 'navigate']);
  });

  test('a prefetch that fails is not an unhandled rejection', async () => {
    // no reply for /gone, so fetch rejects
    await start('<a href="/gone">gone</a><main></main>', { prefetch: true });

    fire(document.querySelector('a')!, 'pointerdown');
    await settle();

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('a double click on a prefetched link renders the page once', async () => {
    const html = page('Two', '<main>two</main>');
    // a real Response, whose body can be read only once
    fetchMock.mockImplementation(() =>
      Promise.resolve(
        new Response(html, { headers: { 'content-type': 'text/html' } })
      )
    );
    await start('<a href="/two">two</a><main></main>', { prefetch: true });
    const error = vi.fn();
    document.addEventListener('navigate:error', error);
    const a = document.querySelector('a')!;

    fire(a, 'pointerdown');
    click(a);
    fire(a, 'pointerdown');
    click(a);
    await settle();
    await sleep(10);
    document.removeEventListener('navigate:error', error);

    expect(error).not.toHaveBeenCalled();
    expect(document.querySelector('main')!.textContent).toBe('two');
  });

  const prefetchSignals = () =>
    fetchMock.mock.calls
      .filter(([, init]) => (init?.headers as any)?.['X-Sec-Purpose'])
      .map(([, init]) => init!.signal as AbortSignal);

  test('a prefetch replaced by another is aborted', async () => {
    replies['/a'] = { body: page('A', '<main>a</main>') };
    replies['/b'] = { body: page('B', '<main>b</main>') };
    await start(
      '<a id="a" href="/a">a</a><a id="b" href="/b">b</a><main></main>',
      { prefetch: true }
    );

    fire(document.querySelector('#a')!, 'pointerdown');
    fire(document.querySelector('#b')!, 'pointerdown');

    expect(prefetchSignals().map((s) => s.aborted)).toEqual([true, false]);
  });

  test('unmounting aborts a pending prefetch', async () => {
    replies['/two'] = { body: page('Two', '<main>two</main>') };
    const app = await start('<a href="/two">two</a><main></main>', {
      prefetch: true,
    });
    fire(document.querySelector('a')!, 'pointerdown');

    app.unmount();
    current = undefined;

    expect(prefetchSignals()[0].aborted).toBe(true);
  });

  test('unmounting stops prefetching', async () => {
    const app = await start('<a href="/two">two</a><main></main>', {
      prefetch: true,
    });
    app.unmount();
    current = undefined;

    fire(document.querySelector('a')!, 'pointerdown');
    fire(document.querySelector('a')!, 'pointerover');
    await sleep(PAUSE);

    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('navigate: history', () => {
  // longer than the plugin's wait for scrolling to stop
  const SAVE_PAUSE = 250;

  test('back re-fetches the previous page and restores its scroll', async () => {
    replies['/'] = {
      body: page('Home', '<a href="/two">Two</a><main>Home</main>'),
    };
    replies['/two'] = {
      body: page('Two', '<a href="/">Home</a><main>Two</main>'),
    };
    await start('<a href="/two">Two</a><main>Home</main>');
    Object.defineProperty(window, 'scrollY', {
      value: 240,
      configurable: true,
    });

    click(document.querySelector('a')!);
    await settle();
    expect(document.querySelector('main')!.textContent).toBe('Two');

    history.replaceState(history.state, '', '/');
    window.dispatchEvent(new PopStateEvent('popstate', { state: { y: 240 } }));
    await settle();

    expect(document.querySelector('main')!.textContent).toBe('Home');
    expect(window.scrollTo).toHaveBeenLastCalledWith(0, 240);
  });

  test("takes over the browser's scroll restoration, and gives it back", async () => {
    history.scrollRestoration = 'auto';
    const app = await start('<main>Home</main>');

    expect(history.scrollRestoration).toBe('manual');

    app.unmount();
    current = undefined;
    expect(history.scrollRestoration).toBe('auto');
  });

  test('back to a URL with a hash restores the saved position, not the anchor', async () => {
    replies['/two'] = {
      body: page('Two', '<main>Two<h2 id="end">End</h2></main>'),
    };
    await start('<main>Home</main>');
    const into = vi.fn();
    Element.prototype.scrollIntoView = into;

    history.replaceState(null, '', '/two#end');
    window.dispatchEvent(new PopStateEvent('popstate', { state: { y: 500 } }));
    await settle();

    expect(window.scrollTo).toHaveBeenLastCalledWith(0, 500);
    expect(into).not.toHaveBeenCalled();
  });

  test('forward returns to where the user left the page', async () => {
    replies['/'] = {
      body: page('Home', '<a href="/two">Two</a><main>Home</main>'),
    };
    replies['/two'] = {
      body: page('Two', '<a href="/">Home</a><main>Two</main>'),
    };
    await start('<a href="/two">Two</a><main>Home</main>');
    let y = 0;
    Object.defineProperty(window, 'scrollY', {
      get: () => y,
      configurable: true,
    });

    click(document.querySelector('a')!);
    await settle();
    // the user reads /two down to 500, then goes back and forward again
    y = 500;
    window.dispatchEvent(new Event('scroll'));
    await sleep(SAVE_PAUSE);
    history.back();
    await sleep(20);
    await settle();
    y = 0;
    history.forward();
    await sleep(20);
    await settle();

    expect(location.pathname).toBe('/two');
    expect(window.scrollTo).toHaveBeenLastCalledWith(0, 500);
  });

  test('a scroll just before back is not saved on the entry it lands on', async () => {
    replies['/'] = {
      body: page('Home', '<a href="/two">Two</a><main>Home</main>'),
    };
    replies['/two'] = {
      body: page('Two', '<a href="/">Home</a><main>Two</main>'),
    };
    await start('<a href="/two">Two</a><main>Home</main>');
    let y = 0;
    Object.defineProperty(window, 'scrollY', {
      get: () => y,
      configurable: true,
    });

    click(document.querySelector('a')!);
    await settle();
    y = 500;
    window.dispatchEvent(new Event('scroll'));
    history.back();
    await sleep(SAVE_PAUSE);
    await settle();

    expect(location.pathname).toBe('/');
    expect(history.state.y).toBe(0);
  });

  test('ignores a popstate that only changes the hash', async () => {
    await start('<main>Home</main>');

    history.replaceState(null, '', '/#part');
    window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
    await settle();

    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('navigate: falls back to a full load', () => {
  let assign: ReturnType<typeof vi.fn>;

  const stubLocation = () => {
    assign = vi.fn();
    const real = location;
    vi.stubGlobal('location', {
      get href() {
        return real.href;
      },
      get origin() {
        return real.origin;
      },
      get pathname() {
        return real.pathname;
      },
      get search() {
        return real.search;
      },
      get hash() {
        return real.hash;
      },
      assign,
    });
  };

  test.each([
    ['a JSON response', { body: '{}', type: 'application/json' }],
    [
      'a cross-origin redirect',
      { body: page('X', '<main>x</main>'), url: 'https://example.com/x' },
    ],
    [
      'a link answered with an error page',
      { body: page('Oops', '<main>500</main>'), status: 500 },
    ],
  ])('on %s', async (_, reply) => {
    replies['/x'] = reply as Reply;
    await start('<a href="/x">x</a><main id="main">Home</main>', {
      target: '#main',
    });
    stubLocation();

    click(document.querySelector('a')!);
    await settle();

    expect(assign).toHaveBeenCalledWith(ORIGIN + '/x');
    expect(document.querySelector('main')!.textContent).toBe('Home');
  });

  test('stops downloading a response that is not HTML before loading it', async () => {
    const cancel = vi.fn(() => Promise.resolve());
    replies['/report.pdf'] = { body: '%PDF', type: 'application/pdf', cancel };
    await start('<a href="/report.pdf">report</a><main>Home</main>');
    stubLocation();

    click(document.querySelector('a')!);
    await settle();

    expect(cancel).toHaveBeenCalled();
    expect(assign).toHaveBeenCalledWith(ORIGIN + '/report.pdf');
  });

  test('on a network error, and reports navigate:error', async () => {
    await start('<a href="/missing">x</a><main></main>');
    stubLocation();
    const error = vi.fn();
    document.addEventListener('navigate:error', error);

    click(document.querySelector('a')!);
    await settle();

    expect(assign).toHaveBeenCalledWith(ORIGIN + '/missing');
    expect(error).toHaveBeenCalledOnce();
    document.removeEventListener('navigate:error', error);
  });

  test('when the fetched page has no target', async () => {
    replies['/x'] = { body: page('X', '<div>no main here</div>') };
    await start('<a href="/x">x</a><main id="main">Home</main>', {
      target: '#main',
    });
    stubLocation();

    click(document.querySelector('a')!);
    await settle();

    expect(assign).toHaveBeenCalledWith(ORIGIN + '/x');
  });

  test("when the head's tracked scripts or styles differ", async () => {
    replies['/x'] = {
      body: page(
        'X',
        '<main>x</main>',
        '<script src="/app.v2.js" data-navigate-track></script>'
      ),
    };
    await start('<a href="/x">x</a><main>Home</main>');
    document.head.insertAdjacentHTML(
      'beforeend',
      '<script src="/app.v1.js" data-navigate-track></script>'
    );
    stubLocation();

    click(document.querySelector('a')!);
    await settle();

    expect(assign).toHaveBeenCalledWith(ORIGIN + '/x');
  });

  test('a POST redirected to another origin loads where it led', async () => {
    replies['/pay'] = {
      body: page('Checkout', '<main>pay</main>'),
      url: 'https://pay.example.com/checkout/1',
    };
    await start(
      '<form action="/pay" method="post"><button>Pay</button></form><main>Cart</main>'
    );
    stubLocation();

    document.querySelector('button')!.click();
    await settle();

    // a GET of the redirect target; the POST itself is never replayed
    expect(assign).toHaveBeenCalledWith('https://pay.example.com/checkout/1');
  });

  // fetch cannot tell a 303 from a 307 or 308, so the fallback never
  // re-sends the form: it loads the target with a GET
  test('a POST redirected to a page it cannot render loads where it led', async () => {
    replies['/save'] = {
      body: page('Gone', '<div>gone</div>'),
      status: 404,
      url: ORIGIN + '/gone',
    };
    await start(
      '<form action="/save" method="post"><button>Save</button></form><main id="main">Form</main>',
      { target: '#main' }
    );
    stubLocation();

    document.querySelector('button')!.click();
    await settle();

    expect(assign).toHaveBeenCalledWith(ORIGIN + '/gone');
    expect(document.querySelector('main')!.textContent).toBe('Form');
  });

  test('a POST answered with a file is not replayed', async () => {
    replies['/export'] = { body: 'a,b', type: 'text/csv' };
    await start(
      '<form action="/export" method="post"><button>Export</button></form><main>Report</main>'
    );
    stubLocation();

    document.querySelector('button')!.click();
    await settle();

    expect(assign).not.toHaveBeenCalled();
  });

  test('without the morph plugin installed', async () => {
    replies['/x'] = { body: page('X', '<main>x</main>') };
    document.body.innerHTML = '<a href="/x">x</a><main>Home</main>';
    const app = createApp().use(navigate);
    app.mount();
    current = app;
    stubLocation();
    const error = vi.fn();
    document.addEventListener('navigate:error', error);
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});

    click(document.querySelector('a')!);
    await settle();

    expect(assign).toHaveBeenCalledWith(ORIGIN + '/x');
    expect(String(error.mock.calls[0][0].detail.error)).toMatch(/morph/);
    expect(consoleError.mock.calls[0][0]).toMatch(/morphPlugin/);
    consoleError.mockRestore();
    document.removeEventListener('navigate:error', error);
  });
});

describe('navigate: head', () => {
  test('ignores scripts and styles that are not tracked', async () => {
    replies['/x'] = {
      body: page('X', '<main>x</main>', '<script src="/page-x.js"></script>'),
    };
    await start('<a href="/x">x</a><main>Home</main>');
    document.head.insertAdjacentHTML(
      'beforeend',
      '<script src="/page-home.js"></script>'
    );

    click(document.querySelector('a')!);
    await settle();

    expect(document.querySelector('main')!.textContent).toBe('x');
  });
});

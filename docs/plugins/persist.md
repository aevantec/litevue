---
title: persist
---

# persist <Badge type="section" text="Plugin" />

Save a scope or store to storage, and restore it on the next page load.

```js
import { persist } from '@aevantec/litevue/plugins';
createApp().use(persist).mount();
```

```html
<div v-scope="{ theme: 'light' }" v-persist="prefs">…</div>
```

## Syntax

| Form | Meaning |
| --- | --- |
| `v-persist="key"` | Persist the scope's state under `key` |
| `v-persist:prop="key"` | Persist only `prop` |
| `v-persist:a,b="key"` | Persist only `a` and `b` |

The value is a literal key, not an expression, stored as `litevue:<key>`. With
no value, the element's `id` is used.

The HTML parser lowercases attribute names, so `v-persist:firstName` lists the
key `firstname`, which does not match a `firstName` property. Name the
properties you list in lowercase, or persist camelCase properties with
`persistStore()` and its `keys` option. In development, a listed key that is
not in the scope logs a warning.

### Modifiers

| Modifier | Meaning |
| --- | --- |
| `.local` | `localStorage` — the default |
| `.session` | `sessionStorage` |
| `.<name>` | A storage registered with `registerStorage(name, …)` |

Registered storage names are not case-sensitive. The HTML parser lowercases the modifier,
so a storage registered as `myVault` is selected by `v-persist.myVault`, which
arrives as `.myvault`, and by `{ storage: 'myVault' }` alike.

## Signature

For stores and custom storage, from `@aevantec/litevue/plugins`:

```ts
persistStore(name: string, options?: {
  key?: string;       // stored as litevue:<key>; defaults to the store name
  keys?: string[];    // only these properties
  storage?: string | PersistStorage;
}): () => void        // returns a function that stops persisting

registerStorage(name: string, storage: PersistStorage): void
setDefaultStorage(storage: string | PersistStorage): void

interface PersistStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
```

## Examples

<<< ../.vitepress/demos/persist.html{html}

<LiveDemo src="persist" plugins="persist" />

### Selected properties

Keep durable state and leave scratch state out:

```html
<div v-scope="{ draft: '', to: '', sending: false }" v-persist:draft,to="composer">
  …
</div>
```

Properties left out are neither saved nor restored.

### Persisting a store

Stores have no element, so use `persistStore()` after registering the store:

```js
import { store } from '@aevantec/litevue';
import { persistStore } from '@aevantec/litevue/plugins';

store('cart', { items: [], coupon: '' });

persistStore('cart'); // restores now, saves on every change
persistStore('cart', { keys: ['items'] }); // only some properties
persistStore('cart', { key: 'v2:cart' }); // a custom storage key
```

### Choosing a storage

Different data can live in different places — a modifier on the directive, a
`storage` option for a store:

```html
<div v-scope="{ theme: 'dark' }" v-persist="prefs">…</div>
<div v-scope="{ step: 1 }" v-persist.session="wizard">…</div>
<div v-scope="{ draft: '' }" v-persist:draft.session="composer">…</div>
```

```js
persistStore('preferences'); // localStorage
persistStore('wizard', { storage: 'session' }); // sessionStorage
```

`localStorage` and `sessionStorage` are accepted as option values too, as
aliases of `local` and `session`.

### Custom storage

Anything with `getItem` and `setItem` works — an in-memory map, an IndexedDB
shim, a server-backed store. Pass it directly, or register it by name to use it
as a modifier too:

```js
import { registerStorage, setDefaultStorage } from '@aevantec/litevue/plugins';

registerStorage('vault', myStorage);
persistStore('secrets', { storage: 'vault' });

// move every persisted value to sessionStorage at once
setDefaultStorage('session');
```

```html
<div v-scope="{ token: '' }" v-persist.vault="secrets">…</div>
```

## Behavior

- By default every own property that is not a function and does not start with `$` is persisted.
- Nested changes save too. A burst of changes in one tick is written once.
- Methods, getter-only properties and [`computed()`](/globals/computed) values are skipped, even when listed in `keys` — they cannot be assigned back.
- `persistStore()` restores immediately, so values an `init()` seeded are replaced by anything already saved.
- `v-persist` restores after the element's children are set up, because the directives on an element run after its children are walked. A child that reads a value only once sees the default. With `v-scope="{ tab: 'profile' }"` and `'billing'` saved, bindings such as `{{ tab }}` and `:class` update to `'billing'`, but a nested `v-scope="{ active: tab }"` copies `'profile'`, and so does a component prop. Read the value through a getter, such as `v-scope="{ get active() { return tab } }"`, or keep it in a store persisted with `persistStore()` before mounting.
- A per-use storage beats the default. Call `setDefaultStorage()` before `persistStore()` and before mounting.
- If a storage cannot be used — an unknown modifier, or `localStorage` blocked by the browser — the state still works, it is just not saved. It is never saved to the default storage instead, so a misspelled modifier, or a storage registered only after mounting, cannot place the state in `localStorage`. Call `registerStorage()` before mounting. `persistStore()` and an unknown modifier log a development error explaining why; `v-persist` without a modifier on blocked `localStorage` logs nothing.
- A write that fails, for example because storage is full, is skipped without an error, and the next change tries again. A saved value that cannot be parsed is ignored, so the state starts from its defaults.
- Values round-trip through JSON. A `Date` comes back as a string, `Map` and `Set` come back as empty objects, and a class instance comes back as a plain object without its methods. Persist plain data, and convert on the way in and out.
- Other tabs are not kept in sync. Each tab restores on load and then writes its own changes, so with the same page open twice, the last change in either tab is what the next load restores.
- Stored values are plain JSON in the browser. Do not persist secrets to `localStorage`.

## Related

[store()](/globals/store) · [watchEffect()](/globals/watch-effect) · [Installation](/plugins/installation)

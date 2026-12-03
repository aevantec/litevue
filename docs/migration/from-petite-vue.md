---
title: Migrating from petite-vue
---

# Migrating from petite-vue <Badge type="section" text="Migration" />

LiteVue continues from petite-vue 0.4.1, which is no longer actively maintained upstream. Almost everything petite-vue does works unchanged. The three exceptions, a `Map` or `Set` in state, a `Set` model on `<select multiple>` and the new reserved scope keys, are listed below with the other changes.

## Package and globals

|                 | petite-vue             | LiteVue             |
| --------------- | ---------------------- | ------------------- |
| npm package     | `petite-vue`           | `@aevantec/litevue` |
| IIFE/UMD global | `PetiteVue`            | `LiteVue`           |
| Bundle files    | `dist/petite-vue.*.js` | `dist/litevue.iife.js`, `dist/litevue.umd.js`, `dist/litevue.mjs` (ESM), plus [`.dev` builds](/start-here/installation#development-builds) |

```diff
- import { createApp } from 'petite-vue';
+ import { createApp } from '@aevantec/litevue';
```

## Lifecycle hook rename

`@vue:mounted` / `@vue:unmounted` are now `@mounted` / `@unmounted`. The old prefixed names still work but warn in the development build:

```diff
- <div v-if="show" @vue:mounted="setup" @vue:unmounted="teardown"></div>
+ <div v-if="show" @mounted="setup" @unmounted="teardown"></div>
```

This also restores petite-vue code written for v0.3 and earlier, which used the unprefixed names.

## Behavioral fixes you inherit

- The scoped-context write trap no longer recurses with modern `@vue/reactivity` (petite-vue 0.4.1 fails with current `@vue/reactivity` versions).
- Published TypeScript types resolve; petite-vue's types reference a devDependency.
- `mount()` can be called repeatedly on one app; `unmount()` tears down every batch instead of only the last, and `unmount(el)` tears down only the regions at or inside `el`.
- `v-for` and `v-if` work as direct children of a `<template v-if>` or `<template v-for>`; petite-vue throws.
- An update made while others are being applied is no longer lost — for example, `{{ a }}-{{ x }}` beside a `v-effect` that sets `x` from `a`.
- Updates run parents first, as in Vue. Clearing `item` and closing the `v-if` that shows `{{ item.title }}` in the same tick no longer reports a `TypeError`; petite-vue re-renders the content before removing it.
- `:title="null"` removes the attribute, as Vue does; petite-vue writes the text `"null"` on any name the element has as a property.
- `:readonly="false"` leaves the field editable, as Vue does; petite-vue writes `readonly="false"`, which makes it read-only. The same holds for `novalidate`, `formnovalidate`, `allowfullscreen` and `playsinline`.
- `v-model.trim.number` yields a number; in petite-vue `.trim` disables `.number`.
- Keys deleted from an object bound with `v-bind="obj"` or `:style="obj"` are cleared, not only keys missing from a replacement object.
- A static `class` on an SVG element survives `:class`; petite-vue renders `class="baseVal animVal …"`.
- Vue's key aliases work — `.esc`, `.space`, `.up`, `.down`, `.delete` — and `.left` / `.right` filter arrow keys on keyboard events.
- `v-html` renders `undefined` and `null` as empty; petite-vue writes the text `"undefined"`.
- An empty `v-if=""` renders nothing; petite-vue renders the element unconditionally. An empty `v-else-if=""` is a false branch; petite-vue ends the chain there and renders every element after it.
- An arrow or function expression as a handler, such as `@click="() => n++"`, is called with the event, as in Vue; petite-vue creates the function and never calls it.
- `v-show` shows an element that starts with an inline `style="display: none"`; petite-vue restores that `none`, so the element never appears.
- `v-model` on a field whose model is `undefined` renders it empty; petite-vue writes the text `"undefined"`.
- `v-bind="{ class: … }"` merges with a static `class`, as `:class` does; petite-vue replaces it.
- `:style` sets and clears only the properties it binds, so static inline styles survive; in petite-vue a string `:style` replaces the whole attribute and a falsy one removes it.
- A `v-once` nested inside another keeps the whole outer region static; in petite-vue the content after the inner one stays reactive.
- A `$template` selector that does not parse is reported to [`app.onError()`](/essentials/error-handling#app-onerror) and the rest of the page still mounts; in petite-vue it throws out of `mount()`. A selector that names an element other than a `<template>` adds nothing to the region instead of throwing.
- A `v-for` with a repeated `:key` rebuilds the earlier row on each update; in petite-vue that row is left in the page and can no longer be removed.
- `.once` counts only calls the other modifiers let through, so `@click.self.once` survives clicks on child elements; in petite-vue the first event removes the listener even when a modifier rejected it.
- A `<select v-model>` shows the selected value even when its options render after the model, for example from a request; petite-vue shows whichever option the browser selects, usually the first. Checkboxes and radios likewise re-sync when their bound `:value` changes.
- A `v-for` that destructures a `null` item, as in `{ id } in items`, renders that row empty; in petite-vue it throws out of `mount()`.
- A getter in a `v-scope` object is not run at setup, so one that throws is reported where it is read; in petite-vue it stops the whole page from mounting.
- An unchanged bound value is not set again, so refetching a list whose fresh objects hold the same URLs leaves each `<video :src>` playing and each `<iframe :src>` loaded; petite-vue assigns the property on every update, which restarts the load.
- A key modifier such as `@keydown.enter` ignores a keyboard event that has no `key`, as Chrome dispatches when it autofills a field; petite-vue runs the handler for it.
- Text inside a `<script>` element, such as a `text/x-template`, is left as written; petite-vue interpolates its `{{ }}`.
- `{{ }}` shows an `Error`, a `Date` and an object with its own `toString()` through `String()`, as Vue does, so an error reads `Error: boom`; petite-vue shows `{}` for the error, the date as a quoted ISO string and the object as JSON.
- `:width` and `:height` on `img`, `video`, `canvas` and `source` accept a value such as `'50%'`; petite-vue sets the numeric property, which turns it into `0`.
- `v-for` over a string renders one item per character, as in Vue; petite-vue renders nothing.
- The compiled-expression cache is bounded, so a page that morphs in server HTML with per-record data does not grow it for its whole life.
- A `Map`, `Set`, `WeakMap` or `WeakSet` in state is no longer tracked, because its reactivity support is left out of the build for size. petite-vue tracks them, so a page that calls `set.add()` or `map.set()` and expects the page to update stops updating, without an error. Assign a new collection instead, as in `this.tags = new Set([...this.tags, tag])`, or use an array or a plain object; see [reactive()](/globals/reactive#behavior).
- A `<select multiple>` model must be an array. petite-vue also reads a `Set`; LiteVue selects nothing for one and warns in the development build, since a `Set` cannot update reactively here. Convert with `[...set]`.
- A binding on a custom element defined after `mount()` is held and set as a property once the element is defined; petite-vue writes an attribute, so `false` becomes `"false"`, which a boolean property reads as on, and an object becomes `"[object Object]"`.
- Custom elements inside `<template v-if>` and `<template v-for>` are upgraded before their bindings run, so `:prop` reaches the property; petite-vue binds them first and writes attributes.
- `v-model.trim`, `.number` and IME input leave what the user is typing alone when `v-model` is on an element that wraps its input, such as `<my-field v-model.trim="name"><input /></my-field>`, and inside a shadow root; petite-vue rewrites the field as the user types.
- Reserved scope keys grew: `$store`, `$watch`, `$id`, `$root` join `$refs` / `$nextTick` / `$s`. Rename any conflicting data properties.

## Everything new is opt-in

The [devtools](/globals/devtools), [plugin system](/plugins/), [global store](/globals/store), [magic properties](/magics/el), [extra event modifiers](/directives/v-on#litevue-modifiers), [`v-teleport`](/directives/v-teleport), and [transitions](/plugins/transition) are all additions. Adopting LiteVue needs no template changes beyond the three exceptions above.

Four later additions are worth knowing about specifically, because petite-vue has no equivalent and each replaces a workaround petite-vue requires:

- [`computed()`](/globals/computed) gives you **cached** derived state. Scope getters are reactive in petite-vue too, but they re-run on every read — so a getter read by three bindings is evaluated three times per update, with no memoized option.
- [Lazy mounting](/directives/v-scope#mounting-on-demand) — `v-scope.visible`, `.idle` and `.interaction` — leaves a region unbound until it is needed. Previously every scope on the page paid its setup cost at load, and deferring one meant wiring up an `IntersectionObserver` and a manual `mount()` yourself.
- The [morph plugin](/plugins/morph) updates a live region from new server HTML **in place**. Previously the only option was replacing the markup and re-mounting, which resets scope state and loses focus, caret and scroll.
- An [event handler can `await`](/directives/v-on#async-handlers), as in `@click="result = await save()"`. In petite-vue that handler fails to compile, so the result has to be assigned in `save().then((r) => (result = r))`.

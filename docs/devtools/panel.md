---
title: Inspector Panel
---

# Inspector Panel <Badge type="section" text="Devtools" />

An in-page inspector for checking and changing state while you develop. It ships
as a separate bundle (~8kb<!-- size:dist/litevue-devtools.iife.js --> gzipped),
so it adds nothing to the core. Load it **after** the library, and **only during
development**.

The window below runs the real panel against a small sample app.

<DevtoolsPreview />

## Load it with a script tag

```html
<script src="https://unpkg.com/@aevantec/litevue" defer init></script>
<script
  src="https://unpkg.com/@aevantec/litevue/dist/litevue-devtools.iife.js"
  defer
></script>
```

## Load it from npm

The panel is a **side-effect import**: importing it mounts the inspector, and
there is nothing to call.

The module also exports `init()`, which the import has already run. Call it
only when the panel loaded before LiteVue: the panel then finds no
`window.__LITE_VUE__`, warns and builds nothing, and `init()` builds it once
LiteVue has loaded. Once the panel exists, `init()` does nothing.

```js
import { createApp } from '@aevantec/litevue';
import '@aevantec/litevue/devtools';

createApp().mount();
```

Guard it so it never reaches production. With Vite, or anything that exposes
`import.meta.env`, a dynamic import keeps the bundle out of the production build:

```js
import { createApp } from '@aevantec/litevue';

if (import.meta.env.DEV) {
  await import('@aevantec/litevue/devtools');
}

createApp().mount();
```

The webpack and Node equivalent:

```js
if (process.env.NODE_ENV !== 'production') {
  await import('@aevantec/litevue/devtools');
}
```

::: tip Import it before mounting
The panel picks up apps and stores through registry events, so import order is
not critical. Importing before `mount()` means the first render is already
captured when the panel opens.
:::

## Find a scope

A `⚡ LiteVue` pill appears at the bottom right and expands into the panel.

- **Elements** and **Stores** tabs list every scope and store, with live counts.
- Scopes are labelled as tags. The name comes from [`v-name`](/directives/v-name),
  then the [component](/essentials/components#registering-by-name) the scope came
  from, then the id, then the tag: `v-scope="Cart()"` reads as `<Cart>`.
- Nested `v-scope` regions form a **collapsible tree**. Content moved by
  [`v-teleport`](/directives/v-teleport) is placed under the scope it was
  written in, not under its target.
- The **filter** matches names *and* state, case-insensitively: `2026` finds the
  scope holding it, and the row shows the path that matched, such as
  `user.meta.tags.0`. Array positions are not matched as names, so `1` does
  not find every list with two items. A match keeps its ancestors visible, so it is never left
  indented under nothing. Escape clears the filter. The elements of a typed
  array, such as a `Uint8Array`, are not searched.
- Hovering a row highlights its element. **Pick mode** works the other way:
  click any element on the page to select its scope, including teleported
  content.
- The selected scope or store is exposed as `window.$scope`, for the console.

## Read and edit state

- The state view separates a scope's own state from what it inherits.
- Arrays and objects render as an **expandable tree**. A `Map` or `Set` shows
  its size, as in `Map(2)` or `Set(3)`, and expands to its entries, which are
  read-only. Each `Map` entry is labelled with a preview of its key, so object
  and symbol keys are listed, and the keys `1` and `"1"` remain separate rows.
- Every primitive value edits inline, keeping its type; booleans get a checkbox.
  Enter or leaving the field applies the edit, and Escape cancels it. A field
  you leave without changing its text is not written, and neither is text that
  is not a number in a number or `BigInt` field: an empty field is not `0`, and
  `12abc` is not `12`. A string's line breaks are kept unless you edit it, since
  the single-line field cannot show them.
- Derived values, getter-only properties, properties that cannot be written,
  such as those of a frozen object, and [`computed()`](/globals/computed) are
  read-only, and so is everything inside an array or object they return.
  A getter that throws is shown as `(threw)`, and the rest of
  the scope stays inspectable.
- An **add-key row** adds a top-level key, and each top-level row has a ✕ to
  delete it.

## See installed plugins

The puzzle-piece button in the panel bar opens the **plugins view**, which
lists each [`app.use()`](/globals/create-app#the-app-instance) in install order. Its tooltip
shows the count.

- Each row shows the plugin's function name, or `plugin N` for an object-form
  or anonymous plugin, followed by the directives and magics it registered,
  such as `v-focus v-trap` or `$morph`. In minified code the name may be
  meaningless, so the registrations are the reliable guide.
- **no teardown** marks a plugin that returned no cleanup function. Most
  plugins only register directives and need none. It matters for a plugin that
  adds page-wide listeners or timers, which a full `unmount()` cannot then
  release.
- The view takes the whole panel. Press the button again to return to scopes.
- Plugins are recorded in [development builds](/start-here/installation#development-builds)
  only. Against a production build the view is empty.

## Arrange the panel

- The **layout** menu in the header offers four layouts: **floating**,
  **docked to the left** or **to the right** at full height, and **docked to
  the bottom** at full width. Its button shows the current layout's icon.
- Floating, the panel **drags** by its header. It **resizes** by a handle on the edge that
  moves in each layout: a corner when floating, the right edge when docked to
  the left, the top edge when docked to the bottom, and the left edge when
  docked to the right. Floating, the corner follows the pointer and the header
  stays where it is.
- Each layout keeps its own size. Both dimensions are bounded, no smaller than
  320&nbsp;×&nbsp;320 and no larger than the viewport less a 12px margin on
  each side.
- The **theme** menu offers dark, light and system; system follows the
  operating system's setting as it changes.
- Both menus work from the keyboard: the arrow keys move between options,
  Enter or Space picks one, and Escape closes the menu.
- Open state, position, size, layout and theme are remembered between reloads.

Everything the panel shows comes from the public [Devtools API](/globals/devtools),
and one line [disables it all in production](/globals/devtools#disabling-in-production).

## Next

Inspect from the browser's own devtools with the
[Browser Extension](/devtools/extension).

---
title: Lifecycle
---

# Lifecycle <Badge type="section" text="Essentials" />

Listen to the special `mounted` and `unmounted` events on any element:

```html
<div
  v-if="show"
  @mounted="console.log('mounted on: ', $el)"
  @unmounted="console.log('unmounted: ', $el)"
></div>
```

- `@mounted` fires after the element is compiled and inserted (next tick).
- `@unmounted` fires when the owning block is torn down — for example when a [`v-if`](/directives/v-if) branch switches, the app or that region is unmounted, or [morph](/plugins/morph) removes the element.
- Inside a region deferred with [`v-scope.visible`, `.idle` or `.interaction`](/directives/v-scope#mounting-on-demand), `@mounted` fires when that region mounts, not at page load.
- With a [leave transition](/plugins/transition#with-v-if-and-v-for), `@unmounted` waits until the animation finishes.

Combine with [`$watch`](/magics/watch) to react to state from a lifecycle hook:

```html
<div
  v-scope="{ count: 0, save(v) { localStorage.setItem('count', v) } }"
  @mounted="$watch('count', (v) => save(v))"
></div>
```

::: info Deprecated aliases
The petite-vue names `@vue:mounted` / `@vue:unmounted` still work but log a deprecation warning in dev. See [migrating from petite-vue](/migration/from-petite-vue).
:::

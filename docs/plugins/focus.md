---
title: focus
---

# focus <Badge type="section" text="Plugin" />

Move focus to an element, or keep focus inside one.

```js
import { focus } from '@aevantec/litevue/plugins';
createApp({ editing: false, open: false }).use(focus).mount();
```

## Syntax

| Form | Meaning |
| --- | --- |
| `v-focus="expression"` | Focus the element whenever the value becomes truthy, including on mount |
| `v-trap="expression"` | While truthy, keep keyboard focus inside the element |

### Modifiers

| Modifier | Applies to | Meaning |
| --- | --- | --- |
| `.select` | `v-focus` | Also select the text of an input or textarea |

## Examples

### Focusing an input

<<< ../.vitepress/demos/focus.html{html}

<LiveDemo src="focus" plugins="focus" />

### An accessible modal

```html
<div v-show="open" v-trap="open" role="dialog" aria-modal="true">
  <button>First</button>
  <button @click="open = false">Close</button>
</div>
```

## Behavior

- `v-focus` with a constant `true` works as an autofocus.
- When `v-trap` activates, focus moves to the first focusable child. Tab and Shift+Tab wrap at the edges, and pressing Tab while focus is outside the trap moves it back to the first stop.
- When it deactivates, focus returns to the element that had it before.
- A trap inside a shadow root works the same way, and so does returning focus to a field inside one.
- Focusable means what Tab reaches: links and image-map areas with an `href`, buttons, form fields, a `<details>` element's `<summary>`, iframes, media with `controls`, `contenteditable` elements and elements with a non-negative `tabindex`. Hidden inputs, disabled fields, `tabindex="-1"`, anything hidden with `display: none`, `visibility: hidden` or `v-show` or inside a closed `<details>`, and anything that is `inert` or inside an `inert` element are skipped, so Tab cannot leave the trap past them.
- A radio group counts as one stop, its checked radio or else its first, as Tab treats it. Shift+Tab from the trap element itself, when it holds focus through `tabindex="-1"`, wraps to the last stop.
- Traps can nest, such as a confirmation inside a modal. Only the most recently activated trap handles Tab; when it deactivates, the one around it takes over again. A trap never takes over from an active trap inside it, so when both activate together, for example when both are open at mount, focus enters the inner one and stays there.

## Related

[v-show](/directives/v-show) · [v-teleport](/directives/v-teleport) · [Installation](/plugins/installation)

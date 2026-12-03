---
title: v-bind
---

# v-bind <Badge type="section" text="Directive" />

Bind an attribute or DOM property to an expression.

```html
<img :src="avatarUrl" :alt="name" />
```

## Syntax

| Form | Meaning |
| --- | --- |
| `v-bind:name="expression"` | Bind one attribute or property |
| `:name="expression"` | Shorthand for the above |
| `v-bind="object"` | Bind every key of an object, as `:name` would bind it |

### Modifiers

| Modifier | Meaning |
| --- | --- |
| `.camel` | Convert a kebab-case name to camelCase — `:view-box.camel` sets `viewBox` |

### Values

| Value | Property name (`disabled`, `value`, `title`) | Attribute only (`aria-*`, `data-*`) |
| --- | --- | --- |
| `true` / `false` | Assigned to the property; `false` clears a boolean such as `disabled` | Written as the string `"true"` / `"false"` |
| `null` / `undefined` | Attribute removed; a boolean such as `disabled` becomes `false` | Attribute removed |
| Anything else | Assigned to the property | Written as a string |

A name is treated as a property when the element has one by that name. SVG
elements, and `type`, `form`, `list`, `spellcheck`, `draggable` and `translate`,
always use the attribute. So do `width` and `height` on `img`, `video`, `canvas`
and `source`, as in Vue: their properties hold numbers, so `:width="'50%'"`
would otherwise become `0`.

A custom element has its properties once it is defined, so `:open="false"` or
`:items="list"` reaches the property, including inside `<template v-if>` and
`<template v-for>`. A binding on a custom element that is not defined yet, such
as one whose script loads after `mount()`, is held and set as a property once
the element is defined. Until then, a string, a number or `true` is also
written as an attribute, so a tag that is never defined keeps it; `false`, an
array and an object are not. A hyphenated name such as `aria-label` or
`data-state` is always an attribute.

Some boolean attributes have a camel-cased property, so the lowercase name in
markup does not match it: `readonly`, `novalidate`, `formnovalidate`,
`allowfullscreen` and `playsinline`. These are set as an empty attribute when
the value is truthy or `''`, and removed when it is falsy, so
`:readonly="false"` leaves the field editable.

## Examples

<<< ../.vitepress/demos/v-bind.html{html}

<LiveDemo src="v-bind" />

### Class and style

`:class` accepts a string, an object or an array, and merges with the static
`class` attribute, on SVG elements too. `:style` accepts a string, an object or an array of objects.
It sets and clears only the properties it binds, so a static `style` attribute
and `v-show`'s `display` are kept when the binding changes or becomes `null`.
A property set both statically and by the binding belongs to the binding, and
is cleared rather than restored when the binding drops it.

```html
<span class="badge" :class="{ active: isOpen, muted: !enabled }"></span>
<div :style="{ color: theme.text, marginTop: gap + 'px' }"></div>
```

Style objects also take CSS custom properties and `!important`:

```html
<div :style="{ '--gap': gap + 'px', color: 'red !important' }"></div>
```

### Binding an object

Without an argument, each key is bound as `:name` would be, as a property or an
attribute. A key that disappears is
removed, whether the object is replaced or the key is deleted from it. A `class`
or `style` key merges with the static attribute, as `:class` and `:style` do:

```html
<input v-bind="{ id: fieldId, 'aria-invalid': hasError, placeholder }" />
```

### Dynamic refs

`:ref` is handled by the [`ref`](/directives/ref) directive, so the ref name
can come from an expression:

```html
<input :ref="'field-' + name" />
```

## Behavior

- Dynamic argument names such as `:[name]` are not supported.
- A binding is set again only when its value changes, as in Vue. Replacing a list with fresh objects that hold the same URLs therefore does not restart a `<video>` or reload an `<iframe>`. An array or object bound to `:class` or `:style` is always reapplied, since it may have changed in place. `:value` is also always reapplied, as in Vue, so a field the user has typed into returns to its bound value whenever the binding runs, even when that value has not changed.
- For other attributes that are not properties, bind `null` to remove the attribute, since `false` is written as the string `"false"`: `:aria-hidden="open ? null : 'true'"`.
- `:value` also stores the raw value on the element, so [`v-model`](/directives/v-model) can read non-string option and checkbox values.
- Checkboxes read `:true-value` and `:false-value` as values rather than attributes — see `v-model`.

## Related

[v-model](/directives/v-model) · [ref](/directives/ref) · [Templating](/essentials/templating)

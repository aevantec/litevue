import type { Plugin } from '../../app';
import {
  DOCUMENT_POSITION_FOLLOWING,
  DOCUMENT_POSITION_PRECEDING,
} from '../../dom';

const FOCUSABLE =
  'a[href],area[href],button,input:not([type=hidden]),select,textarea,' +
  'summary,iframe,audio[controls],video[controls],[contenteditable],[tabindex]';

const traps: Element[] = [];

const isTabStop = (e: any, _: number, all: any[]) =>
  e.type !== 'radio' ||
  !e.name ||
  e ===
    (all.find((o) => o.type === 'radio' && o.name === e.name && o.checked) ||
      all.find((o) => o.type === 'radio' && o.name === e.name));

/**
 * Focus utilities.
 *
 * v-focus="expression" — focuses the element when the expression becomes truthy,
 * on mount included, making it an autofocus.
 * - .select  also select the text (inputs/textareas)
 *
 * v-trap="expression" — cycles Tab / Shift+Tab within the element while truthy,
 * for accessible modals. Focus enters the first focusable child and returns to
 * the previous element on release or unmount.
 */
export const focus: Plugin = (app) => {
  app.directive('focus', ({ el, get, effect, modifiers }) => {
    let live = true;
    let on = false;
    effect(() => {
      if (on === (on = !!get())) return;
      Promise.resolve().then(() => {
        if (live && on) {
          (el as HTMLElement).focus();
          if (modifiers?.select && (el as HTMLInputElement).select) {
            (el as HTMLInputElement).select();
          }
        }
      });
    });
    return () => {
      live = false;
    };
  });

  app.directive('trap', ({ el, get, effect }) => {
    let active = false;
    let prevFocus: Element | null = null;
    let prevField: Element | null = null;

    const tabbables = () =>
      [...el.querySelectorAll<HTMLElement>(FOCUSABLE)]
        .filter(
          (e: any) =>
            e.tabIndex >= 0 &&
            !e.matches(':disabled,[inert],[inert] *') &&
            e.checkVisibility?.({ visibilityProperty: true }) !== false
        )
        .filter(isTabStop);

    const onKeydown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || traps.at(-1) !== el) return;
      const els = tabbables();
      if (!els.length) {
        e.preventDefault();
        return;
      }
      const first = els[0];
      const last = els[els.length - 1];
      const current = (el.getRootNode() as Document).activeElement;
      if (!el.contains(current)) {
        e.preventDefault();
        first.focus();
      } else if (
        !(
          (e.shiftKey ? first : last).compareDocumentPosition(current!) &
          (e.shiftKey
            ? DOCUMENT_POSITION_FOLLOWING
            : DOCUMENT_POSITION_PRECEDING)
        )
      ) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };

    const release = () => {
      active = false;
      traps.splice(traps.indexOf(el), 1);
      document.removeEventListener('keydown', onKeydown, true);
      // a component may have replaced its field meanwhile; focus the component
      const target = prevField?.isConnected ? prevField : prevFocus;
      (target as HTMLElement | null)?.focus?.();
    };

    effect(() => {
      const on = !!get();
      if (on && !active) {
        active = true;
        prevFocus = prevField = document.activeElement;
        // inside a shadow root, document.activeElement is the host, not the field
        while (prevField?.shadowRoot?.activeElement)
          prevField = prevField.shadowRoot.activeElement;
        traps.splice(traps.findIndex((t) => el.contains(t)) >>> 0, 0, el);
        document.addEventListener('keydown', onKeydown, true);
        Promise.resolve().then(() => {
          if (active && traps.at(-1) === el)
            (tabbables()[0] || (el as HTMLElement)).focus();
        });
      } else if (!on && active) {
        release();
      }
    });

    return () => {
      if (active) release();
    };
  });
};

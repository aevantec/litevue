import { Directive } from '.';
import { execute } from '../eval';
import { afterWalk } from '../scheduler';
import { setOwner } from '../ownership';
import { inOnce, withOnce } from '../walk';

export const effect: Directive = ({ el, ctx, exp, effect }) => {
  const once = inOnce;
  return afterWalk(() => {
    const previous = setOwner(el);
    try {
      withOnce(once, () =>
        effect(() => execute(ctx.scope, exp, el, { source: 'v-effect', el }))
      );
    } finally {
      setOwner(previous);
    }
  });
};

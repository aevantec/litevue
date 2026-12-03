export const checkAttr = (el: Element, name: string): string | null => {
  const val = el.getAttribute(name);
  if (val != null) el.removeAttribute(name);
  return val;
};

export const listen = (
  el: Element,
  event: string,
  handler: any,
  options?: any
) => {
  el.addEventListener(event, handler, options);
  return () => el.removeEventListener(event, handler, options);
};

const DEFAULT_TIMING_MS = 250;

// the milliseconds after a dash, as in .debounce-500, else 250; null when the
// key is not the modifier re matches
export const timingOf = (re: RegExp, key: string) => {
  const m = re.exec(key);
  return m && (m[1] ? +m[1] : DEFAULT_TIMING_MS);
};

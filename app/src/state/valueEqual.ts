/**
 * Structural equality for the plain data the store keeps (numbers, strings,
 * booleans, null, plain objects and arrays). Store actions use it to skip
 * writes that change no value, and `historyEqual` uses it so a gesture that
 * ends where it started adds no undo entry.
 */

/**
 * True when `a` and `b` hold the same value. Objects compare key by key over
 * the union of their keys, so a key set to `undefined` equals a missing key
 * (a style override `{ shape: undefined }` means the same as `{}`). Arrays
 * compare by length and then element by element. NaN equals NaN. Any other
 * object (a class instance, Map, Set, Date, or an object with a null
 * prototype) equals only itself, since its value is not in its own keys.
 */
export function valueEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a === 'number' && typeof b === 'number') return Number.isNaN(a) && Number.isNaN(b);
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  const proto = Object.getPrototypeOf(a) as unknown;
  if (proto !== Object.getPrototypeOf(b)) return false;
  if (proto === Array.prototype) {
    const xa = a as unknown[];
    const xb = b as unknown[];
    if (xa.length !== xb.length) return false;
    for (let i = 0; i < xa.length; i++) if (!valueEqual(xa[i], xb[i])) return false;
    return true;
  }
  if (proto !== Object.prototype) return false;
  const ra = a as Record<string, unknown>;
  const rb = b as Record<string, unknown>;
  // Own keys only: a variable may be named `constructor` or `__proto__`,
  // which an inherited lookup or `in` would find on every object.
  for (const k of Object.keys(ra)) if (!valueEqual(ra[k], getOwn(rb, k))) return false;
  for (const k of Object.keys(rb)) if (!Object.hasOwn(ra, k) && rb[k] !== undefined) return false;
  return true;
}

/**
 * `r[key]` when `r` has `key` as its own property, else undefined. Maps in
 * the store are keyed by variable and edge ids, and a variable may be named
 * `constructor` (or `__proto__`), which a plain lookup finds on
 * `Object.prototype`.
 */
export function getOwn<T>(r: Record<string, T>, key: string): T | undefined {
  return Object.hasOwn(r, key) ? r[key] : undefined;
}

/**
 * Set `r[key] = value` as an own, enumerable property, also for the key
 * `__proto__`, which a plain assignment would take as the prototype.
 */
export function setOwn<T>(r: Record<string, T>, key: string, value: T): void {
  Object.defineProperty(r, key, { value, writable: true, enumerable: true, configurable: true });
}

/**
 * `{ ...cur, ...updates }`, or `cur` itself when no update changes a value,
 * so an action can skip the write.
 */
export function mergeRecord<T>(cur: Record<string, T>, updates: Record<string, T>): Record<string, T> {
  for (const k of Object.keys(updates)) {
    if (!valueEqual(getOwn(cur, k), updates[k])) return { ...cur, ...updates };
  }
  return cur;
}

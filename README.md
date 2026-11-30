# Broken Nest: Incomplete Prototype Pollution Fix in `nested-property` v4.0.0

Package: [`nested-property`](https://www.npmjs.com/package/nested-property) v4.0.0
License: MIT

This repository reproduces a bypass of the prototype pollution guard in `nested-property` v4.0.0. The v4.0.0 check blocks writes to `Object.prototype`, leaving `Array.prototype`, `Function.prototype`, and other built-in prototypes writable through untrusted paths.

## Technical summary

`nested-property` v4.0.0 throws `ObjectPrototypeMutationError` when traversal hits `Object.prototype`. Because the guard compares `currentObject` against `Reflect.getPrototypeOf({})` with strict equality, other built-in prototypes pass through without raising an error.

When `nested-property.set()` runs on a non-plain root (or traverses through a nested array or function) with paths containing `__proto__` or `constructor.__proto__`, untrusted input can attach properties to `Array.prototype` and `Function.prototype` or overwrite built-in methods like `Array.prototype.toString`. All four vectors in `pocs/prototype-pollution-poc.js` reproduce against `nested-property@4.0.0`.

## Reproducing the PoC

Requirements: Node.js v16+ and npm.

```bash
git clone https://github.com/blah-blah-cell/broken-nest.git
cd broken-nest
npm install
```

`package.json` pins `nested-property@4.0.0`. Verify the installed version:

```bash
npm list nested-property
# nested-property@4.0.0
```

Run the prototype pollution PoC:

```bash
npm run poc
# or
node pocs/prototype-pollution-poc.js
```

Output:

```text
=== nested-property v4.0.0: Prototype Pollution Bypass PoC ===

--- Baseline: Object.prototype via __proto__ ---
[baseline] Blocked with ObjectPrototypeMutationError: Attempting to mutate Object.prototype

--- Vector 1: Array.prototype via __proto__ ---
[1] Array.prototype.polluted: true
[1] Object.prototype.polluted: undefined
[1] [].polluted: true

--- Vector 2: Function.prototype via constructor.__proto__ ---
[2] Function.prototype.polluted: true
[2] (function(){}).polluted: true

--- Vector 3: Array.prototype method hijacking ---
[3] [1,2,3].toString(): HIJACKED
[3] ({}).toString(): [object Object]

--- Vector 4: Array root + constructor.prototype ---
[4] [].injected: owned
[4] ({}).injected: undefined

All 4 bypass vectors succeeded without throwing ObjectPrototypeMutationError.
```

The baseline write to `Object.prototype` triggers `ObjectPrototypeMutationError`, while writes to `Array.prototype` and `Function.prototype` succeed.

## Root cause

In `nested-property/dist/nested-property.js` (line 166), the guard inside `setNestedProperty` checks:

```js
if (currentObject === Reflect.getPrototypeOf({})) {
  throw new ObjectPrototypeMutationError("Attempting to mutate Object.prototype");
}
```

`Reflect.getPrototypeOf({})` evaluates to `Object.prototype`. When traversal resolves `currentObject` to `Array.prototype` or `Function.prototype`, the identity check evaluates to `false` and the assignment runs.

`pocs/prototype-pollution-poc.js` reaches those prototypes by starting from `[]`, `{ data: [] }`, or `{}` and walking through `__proto__`, `constructor.__proto__`, or `constructor.prototype`.

## Impact

Prototype mutations stay active across the Node.js process until restart. Overriding `Array.prototype` methods such as `toString`, `join`, `map`, or `includes` changes the behavior of every array in the process, and properties added to `Function.prototype` appear on every function value, including framework handlers and callbacks.

In practice, this leads to denial of service (for example, overwriting `Array.prototype.map` with a non-function), authorization logic errors (such as altering `Array.prototype.includes` in role checks), or gadget chains in template engines and helpers that read inherited properties on arrays or functions.

Because v4.0.0 ships an explicit `Object.prototype` guard, callers may treat prototype pollution as fixed while non-plain roots remain exposed.

## Other traversal issues in `nested-property`

Three additional scripts in `pocs/` demonstrate related hazards when calling `nested-property` on untrusted input:

- Mass assignment ([`pocs/mass-assignment-poc.js`](./pocs/mass-assignment-poc.js), `npm run poc:mass-assignment`): passing unfiltered paths into `np.set()` overwrites sibling fields like `role`.
- Type confusion ([`pocs/type-confusion-poc.js`](./pocs/type-confusion-poc.js), `npm run poc:type-confusion`): numeric path segments such as `settings.0.theme` instantiate missing intermediate properties as arrays instead of plain objects.
- Fail-open `hasOwn` ([`pocs/fail-open-poc.js`](./pocs/fail-open-poc.js), `npm run poc:fail-open`): `hasNestedProperty()` (lines 122-138 of `dist/nested-property.js`) calls `currentObject.hasOwnProperty(currentProperty)` inside a `try/catch` that returns `false` on any error. A payload with a non-function `hasOwnProperty` field throws a `TypeError`, making `np.hasOwn(req.body, "role")` return `false` even when `role` is present.

## Defensive patch sketch

[`fix-recommendation.js`](./fix-recommendation.js) contains a reference fix covering three checks:

1. `guardedTraversalCheck()` checks `currentObject` against a `PROTECTED_PROTOS` set covering built-in prototypes (`Object.prototype`, `Array.prototype`, `Function.prototype`, `Map.prototype`, `Set.prototype`, `Promise.prototype`, and others).
2. `isSafePath()` and `safeSet()` reject paths containing `__proto__`, `constructor`, or `prototype` before calling `np.set()`.
3. `safeHasOwn()` resolves dot-delimited own properties with `Object.prototype.hasOwnProperty.call()` so shadowed `hasOwnProperty` keys and `Object.create(null)` objects do not fail open.

Run the validation checks with `npm test` (or `npm run fix`).

## Disclosure status

- Confirmed on Node.js v22.22.2 and v24.16.0 with `nested-property@4.0.0`.
- Reported to the `nested-property` maintainer, Snyk, MITRE CVE Program, and the `webdav` maintainer.
- No upstream patch had shipped as of June 4, 2026.

If your application passes user-controlled paths into `nested-property`, validate and allowlist path segments before calling `set()` or move to a maintained alternative. Open an issue on this repository for follow-up or patch coordination.

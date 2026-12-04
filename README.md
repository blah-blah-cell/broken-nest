# broken-nest

Prototype pollution bypass in [`nested-property`](https://www.npmjs.com/package/nested-property) v4.0.0 (MIT).

`nested-property` v4.0.0 blocks writes to `Object.prototype` by throwing `ObjectPrototypeMutationError`. Because the check compares `currentObject` straight against `Reflect.getPrototypeOf({})`, traversal onto `Array.prototype`, `Function.prototype`, or any other built-in prototype slips past without throwing.

Passing an array or function root (or walking through a nested array or function) with `__proto__`, `constructor.__proto__`, or `constructor.prototype` lets callers mutate `Array.prototype` and `Function.prototype` or overwrite built-in methods like `Array.prototype.toString`.

## Run it

Needs Node.js 16+ and npm. `package.json` pins `nested-property@4.0.0`.

```bash
git clone https://github.com/blah-blah-cell/broken-nest.git
cd broken-nest
npm install
npm run poc
```

Output from `node pocs/prototype-pollution-poc.js`:

```text
[baseline] blocked (ObjectPrototypeMutationError): Attempting to mutate Object.prototype
[array __proto__] Array.prototype.polluted = true
[array __proto__] Object.prototype.polluted = undefined
[array __proto__] [].polluted = true
[fn constructor.__proto__] Function.prototype.polluted = true
[fn constructor.__proto__] (() => {}).polluted = true
[array toString] [1,2,3].toString() = HIJACKED
[array toString] ({}).toString() = [object Object]
[array constructor.prototype] [].injected = owned
[array constructor.prototype] ({}).injected = undefined
```

The baseline `{}` -> `__proto__` write throws `ObjectPrototypeMutationError`, while the four `Array.prototype` and `Function.prototype` writes go through.

## Why it happens

Inside `setNestedProperty` (`node_modules/nested-property/dist/nested-property.js:166`):

```js
if (currentObject === Reflect.getPrototypeOf({})) {
  throw new ObjectPrototypeMutationError("Attempting to mutate Object.prototype");
}
```

`Reflect.getPrototypeOf({})` is `Object.prototype`. Once traversal steps onto `Array.prototype` or `Function.prototype` via `[]`, `{ data: [] }`, or `constructor.__proto__`, `===` returns `false` and the assignment runs.

Because v4.0.0 ships `ObjectPrototypeMutationError`, callers assume `np.set()` blocks prototype pollution even when paths hit non-plain objects. Changes to `Array.prototype` or `Function.prototype` stay live across the Node process until restart.

## Other bugs in `pocs/`

- [`pocs/mass-assignment-poc.js`](./pocs/mass-assignment-poc.js) (`npm run poc:mass-assignment`): unfiltered path lets a request overwrite sibling keys like `role`.
- [`pocs/type-confusion-poc.js`](./pocs/type-confusion-poc.js) (`npm run poc:type-confusion`): numeric path segments like `settings.0.theme` create arrays instead of plain objects.
- [`pocs/fail-open-poc.js`](./pocs/fail-open-poc.js) (`npm run poc:fail-open`): `hasNestedProperty()` (`dist/nested-property.js:122-138`) runs `currentObject.hasOwnProperty(currentProperty)` inside a `try/catch` that returns `false` on any error. Sending `{ hasOwnProperty: 1, role: "admin" }` throws a `TypeError`, so `np.hasOwn(req.body, "role")` returns `false` even though `role` is set.

## Patch sketch

[`fix-recommendation.js`](./fix-recommendation.js) has a small workaround:

- `guardedTraversalCheck()` checks `currentObject` against a `Set` of built-in prototypes instead of only `Object.prototype`.
- `isSafePath()` and `safeSet()` reject `__proto__`, `constructor`, and `prototype` segments before calling `np.set()`.
- `safeHasOwn()` uses `Object.prototype.hasOwnProperty.call()` so shadowed `hasOwnProperty` keys and `Object.create(null)` objects do not fail open.

Run `npm test` to check all three.

## Status

- Verified on Node.js v22.22.2 and v24.16.0 with `nested-property@4.0.0`.
- Reported to the `nested-property` maintainer, Snyk, MITRE CVE Program, and the `webdav` maintainer. No upstream fix had shipped as of June 4, 2026.

If your app passes untrusted path strings into `nested-property`, allowlist path segments before calling `set()`.

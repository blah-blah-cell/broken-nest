"use strict";

const assert = require("assert").strict;
const np = require("nested-property");

// Built-in prototypes reachable through __proto__ / constructor traversal.
// nested-property@4.0.0 (dist/nested-property.js:166) only checks Reflect.getPrototypeOf({}).
const PROTECTED_PROTOS = new Set([
  Object.prototype,
  Array.prototype,
  Function.prototype,
  Number.prototype,
  String.prototype,
  Boolean.prototype,
  RegExp.prototype,
  Date.prototype,
  Error.prototype,
  Map.prototype,
  Set.prototype,
  WeakMap.prototype,
  WeakSet.prototype,
  Promise.prototype,
]);

const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function guardedTraversalCheck(currentObject) {
  if (!PROTECTED_PROTOS.has(currentObject)) {
    return;
  }
  const name = currentObject?.constructor?.name ?? "unknown";
  throw new Error(`Refusing to mutate built-in ${name}.prototype`);
}

function isSafePath(path) {
  if (typeof path !== "string" || path.length === 0) {
    return false;
  }
  return !path.split(".").some((seg) => DANGEROUS_KEYS.has(seg));
}

function safeSet(targetNp, obj, path, value) {
  guardedTraversalCheck(obj);
  if (!isSafePath(path)) {
    throw new Error(`Blocked path "${path}"`);
  }
  return targetNp.set(obj, path, value);
}

// Safe alternative to np.hasOwn(): uses Object.prototype.hasOwnProperty.call()
// so shadowed own keys ("hasOwnProperty": 1) and null-prototype objects work.
function safeHasOwn(obj, path) {
  if (obj === null || typeof obj !== "object") {
    return false;
  }
  if (!isSafePath(path)) {
    throw new Error(`Blocked path "${path}"`);
  }

  let cur = obj;
  for (const key of path.split(".")) {
    if (cur === null || (typeof cur !== "object" && typeof cur !== "function")) {
      return false;
    }
    if (!Object.prototype.hasOwnProperty.call(cur, key)) {
      return false;
    }
    cur = cur[key];
  }
  return true;
}

function runTests() {
  for (const proto of [Object.prototype, Array.prototype, Function.prototype]) {
    assert.throws(() => guardedTraversalCheck(proto), /Refusing to mutate/);
  }
  assert.doesNotThrow(() => guardedTraversalCheck({}));

  const blockedVectors = [
    [{ data: [] }, "data.__proto__.polluted", true],
    [{}, "constructor.__proto__.polluted", true],
    [{ data: [] }, "data.__proto__.toString", () => "X"],
    [[], "constructor.prototype.injected", "owned"],
  ];
  for (const [obj, path, val] of blockedVectors) {
    assert.throws(() => safeSet(np, obj, path, val), /Blocked path/);
  }

  const out = {};
  safeSet(np, out, "user.profile.name", "Alice");
  assert.equal(out.user.profile.name, "Alice");

  const shadowed = { role: "admin", hasOwnProperty: 1 };
  assert.equal(np.hasOwn(shadowed, "role"), false);
  assert.equal(safeHasOwn(shadowed, "role"), true);

  const nullProto = Object.assign(Object.create(null), { nested: { flag: true } });
  assert.equal(safeHasOwn(nullProto, "nested.flag"), true);
  assert.equal(safeHasOwn(nullProto, "nested.missing"), false);

  console.log("fix-recommendation checks passed.");
}

module.exports = {
  PROTECTED_PROTOS,
  DANGEROUS_KEYS,
  guardedTraversalCheck,
  isSafePath,
  safeSet,
  safeHasOwn,
};

if (require.main === module) {
  runTests();
}

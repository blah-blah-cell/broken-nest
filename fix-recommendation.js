/**
 * Defensive patch sketch for nested-property v4.0.0.
 *
 * Covers three gaps:
 *   1. Built-in prototype guard (PROTECTED_PROTOS / guardedTraversalCheck)
 *   2. Pre-traversal path segment denylist (DANGEROUS_KEYS / isSafePath / safeSet)
 *   3. Safe own-property lookup that avoids calling obj.hasOwnProperty directly (safeHasOwn)
 */

"use strict";

const np = require("nested-property");

// ---------------------------------------------------------------------------
// 1. Extended built-in prototype guard for setNestedProperty()
// ---------------------------------------------------------------------------
// In nested-property/dist/nested-property.js (line 166), the existing check is:
//
//   if (currentObject === Reflect.getPrototypeOf({})) {
//     throw new ObjectPrototypeMutationError("Attempting to mutate Object.prototype");
//   }
//
// Because Reflect.getPrototypeOf({}) is only Object.prototype, traversal onto
// Array.prototype, Function.prototype, and other built-ins bypasses the check.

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

/**
 * Throws if currentObject is a protected built-in prototype.
 * Intended as a drop-in replacement for the single-prototype check inside setNestedProperty().
 *
 * @param {*} currentObject
 */
function guardedTraversalCheck(currentObject) {
  if (PROTECTED_PROTOS.has(currentObject)) {
    const protoName =
      currentObject && currentObject.constructor && currentObject.constructor.name
        ? `${currentObject.constructor.name}.prototype`
        : "unknown.prototype";
    throw new Error(`Attempted mutation of built-in prototype (${protoName})`);
  }
}

// ---------------------------------------------------------------------------
// 2. Pre-traversal path segment validation
// ---------------------------------------------------------------------------

const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/**
 * Returns true if path is a non-empty string with no prototype-walking segments.
 *
 * @param {string} path - Dot-delimited property path, e.g. "user.profile.name"
 * @returns {boolean}
 */
function isSafePath(path) {
  if (typeof path !== "string" || path.length === 0) {
    return false;
  }
  return !path.split(".").some((segment) => DANGEROUS_KEYS.has(segment));
}

/**
 * Wrapper around np.set() that blocks prototype targets and dangerous path segments.
 *
 * @param {object} targetNp - The nested-property module
 * @param {object|Array} obj - Root object
 * @param {string} path - Dot-delimited property path
 * @param {*} value - Value to assign
 */
function safeSet(targetNp, obj, path, value) {
  guardedTraversalCheck(obj);
  if (!isSafePath(path)) {
    throw new Error(`Dangerous path segment in "${path}"`);
  }
  return targetNp.set(obj, path, value);
}

// ---------------------------------------------------------------------------
// 3. Safe own-property lookup (avoids fail-open try/catch in np.hasOwn)
// ---------------------------------------------------------------------------

/**
 * Checks whether a dot-delimited own property exists without invoking obj.hasOwnProperty().
 * Works on objects with shadowed hasOwnProperty fields and null-prototype objects.
 *
 * @param {object} obj
 * @param {string} path
 * @returns {boolean}
 */
function safeHasOwn(obj, path) {
  if (obj === null || typeof obj !== "object") {
    return false;
  }
  if (!isSafePath(path)) {
    throw new Error(`Dangerous path segment in "${path}"`);
  }

  const segments = path.split(".");
  let current = obj;
  for (let i = 0; i < segments.length; i += 1) {
    if (current === null || (typeof current !== "object" && typeof current !== "function")) {
      return false;
    }
    const key = segments[i];
    if (!Object.prototype.hasOwnProperty.call(current, key)) {
      return false;
    }
    current = current[key];
  }
  return true;
}

// ---------------------------------------------------------------------------
// Validation runner
// ---------------------------------------------------------------------------

function runValidation() {
  let failures = 0;

  function pass(label, detail) {
    console.log(`[PASS] ${label}: ${detail}`);
  }

  function fail(label, detail) {
    failures += 1;
    console.error(`[FAIL] ${label}: ${detail}`);
  }

  console.log("=== Fix Validation ===");

  // Layer 1: guardedTraversalCheck against built-in prototypes and plain objects
  for (const [label, target] of [
    ["Object.prototype", Object.prototype],
    ["Array.prototype", Array.prototype],
    ["Function.prototype", Function.prototype],
  ]) {
    try {
      guardedTraversalCheck(target);
      fail(`Guard (${label})`, "did not throw");
    } catch (err) {
      pass(`Guard (${label})`, err.message);
    }
  }

  try {
    guardedTraversalCheck({});
    pass("Guard (plain object)", "allowed");
  } catch (err) {
    fail("Guard (plain object)", `unexpectedly threw: ${err.message}`);
  }

  // Layer 2: safeSet against all 4 prototype pollution PoC vectors
  const vectors = [
    { obj: { data: [] }, path: "data.__proto__.polluted", value: true, label: "Vector 1" },
    { obj: {}, path: "constructor.__proto__.polluted", value: true, label: "Vector 2" },
    { obj: { data: [] }, path: "data.__proto__.toString", value: () => "X", label: "Vector 3" },
    { obj: [], path: "constructor.prototype.injected", value: "owned", label: "Vector 4" },
  ];

  for (const { obj, path, value, label } of vectors) {
    try {
      safeSet(np, obj, path, value);
      fail(label, `safeSet allowed path "${path}"`);
    } catch (err) {
      pass(label, err.message);
    }
  }

  // Safe path should succeed
  try {
    const result = {};
    safeSet(np, result, "user.profile.name", "Alice");
    if (result.user && result.user.profile && result.user.profile.name === "Alice") {
      pass("Safe path", JSON.stringify(result));
    } else {
      fail("Safe path", `unexpected result: ${JSON.stringify(result)}`);
    }
  } catch (err) {
    fail("Safe path", `unexpectedly threw: ${err.message}`);
  }

  // Layer 3: safeHasOwn against shadowed hasOwnProperty and null-prototype objects
  const shadowedPayload = { role: "admin", hasOwnProperty: 1 };
  if (safeHasOwn(shadowedPayload, "role") === true && np.hasOwn(shadowedPayload, "role") === false) {
    pass("safeHasOwn (shadowed hasOwnProperty)", "returned true where np.hasOwn returned false");
  } else {
    fail("safeHasOwn (shadowed hasOwnProperty)", "did not catch shadowed hasOwnProperty payload");
  }

  const nullProto = Object.assign(Object.create(null), { nested: { flag: true } });
  if (safeHasOwn(nullProto, "nested.flag") === true && safeHasOwn(nullProto, "nested.missing") === false) {
    pass("safeHasOwn (null prototype)", "handled nested own-property lookup");
  } else {
    fail("safeHasOwn (null prototype)", "unexpected lookup result");
  }

  if (failures > 0) {
    console.error(`\nFix validation failed (${failures} failure(s)).`);
    process.exitCode = 1;
  } else {
    console.log("\nAll validation checks passed.");
  }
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
  runValidation();
}

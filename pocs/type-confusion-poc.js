/**
 * Shows implicit array creation when a numeric path segment reaches nested-property.set().
 */

"use strict";

const np = require("nested-property");

console.log("=== Type Confusion PoC ===\n");

const user = {
  username: "bob",
};

console.log("Before update: user.settings =", user.settings);

const requestUpdate = {
  path: "settings.0.theme",
  value: "dark",
};

np.set(user, requestUpdate.path, requestUpdate.value);

console.log("After update:", user);
console.log("Array.isArray(user.settings):", Array.isArray(user.settings));

if (Array.isArray(user.settings)) {
  console.log("\nConfirmed: numeric segment created user.settings as an Array instead of a plain object.");
}

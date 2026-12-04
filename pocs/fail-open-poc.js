"use strict";

const np = require("nested-property");

// hasNestedProperty() calls currentObject.hasOwnProperty(key) inside try/catch { return false }.
// Shadowing hasOwnProperty with a non-function throws a TypeError and makes np.hasOwn() return false.
const req = {
  user: { role: "user", theme: "light" },
  body: {
    role: "admin",
    theme: "dark",
    hasOwnProperty: 1,
  },
};

console.log("before:", req.user);

if (np.hasOwn(req.body, "role")) {
  console.log("blocked: body contains role");
} else {
  console.log("np.hasOwn(body, 'role') returned false, applying fields anyway");
  for (const key of Object.keys(req.body)) {
    np.set(req.user, key, req.body[key]);
  }
}

console.log("after:", req.user);

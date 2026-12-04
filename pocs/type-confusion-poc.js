"use strict";

const np = require("nested-property");

const user = { username: "bob" };

// Numeric path segments cause nested-property to allocate an Array instead of {}.
np.set(user, "settings.0.theme", "dark");

console.log("user:", user);
console.log("Array.isArray(user.settings):", Array.isArray(user.settings));

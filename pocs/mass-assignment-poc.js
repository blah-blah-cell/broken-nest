"use strict";

const np = require("nested-property");

const user = {
  id: 42,
  username: "alice",
  role: "user",
  settings: { theme: "light" },
};

console.log("before:", user);
np.set(user, "role", "superadmin");
console.log("after:", user);

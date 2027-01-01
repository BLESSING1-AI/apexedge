const assert = require("assert");
const fs = require("fs");
const path = require("path");

function listApiJs(dir, acc) {
  fs.readdirSync(dir).forEach(function (name) {
    var full = path.join(dir, name);
    var st = fs.statSync(full);
    if (st.isDirectory()) listApiJs(full, acc);
    else if (/\.(js|ts|mjs|cjs)$/.test(name)) acc.push(full);
  });
  return acc;
}

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("PASS", name); }
  catch (e) { failed++; console.error("FAIL", name, e.message); }
}

test("Hobby plan: at most 12 serverless API entry files", function () {
  var files = listApiJs(path.join(__dirname, "..", "api"), []);
  assert.ok(files.length <= 12, "found " + files.length + " api files: " + files.join(", "));
  assert.ok(files.length >= 1, "expected a router function");
});

test("router file is the only api entry", function () {
  var files = listApiJs(path.join(__dirname, "..", "api"), []).map(function (f) {
    return path.basename(f);
  });
  assert.deepStrictEqual(files, ["[...path].js"]);
});

console.log("\nResult:", passed, "passed,", failed, "failed");
process.exit(failed ? 1 : 0);

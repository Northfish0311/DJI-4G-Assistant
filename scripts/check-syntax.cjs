// Syntax-checks every shipped JavaScript file, so a new file cannot be forgotten in package.json.
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const folders = ["web", "desktop", "scripts"];
const files = [];
const walk = (directory) => {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) { if (entry.name !== "node_modules") walk(full); }
    else if (/\.(?:js|cjs)$/.test(entry.name)) files.push(full);
  }
};
for (const folder of folders) walk(path.join(root, folder));

let failed = 0;
for (const file of files.sort()) {
  const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (result.status !== 0) { failed += 1; process.stderr.write(result.stderr); }
}
console.log(`Checked ${files.length} JavaScript files, ${failed} with errors.`);
process.exitCode = failed ? 1 : 0;

import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const files = ["vite.config.js"];
for (const directory of ["src", "scripts", "test"]) {
  for (const file of readdirSync(directory, { recursive: true })) {
    if (file.endsWith(".js")) files.push(join(directory, file));
  }
}
for (const file of files) {
  const check = spawnSync(process.execPath, ["--check", file], { stdio: "inherit" });
  if (check.error) throw check.error;
  if (check.status !== 0) process.exit(check.status ?? 1);
}

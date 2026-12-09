import { readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";

for (const directory of ["src/engine", "src/trainer", "scripts", "test"]) {
  for (const file of readdirSync(directory).filter(file => file.endsWith(".js"))) {
    execFileSync(process.execPath, ["--check", `${directory}/${file}`], { stdio: "inherit" });
  }
}

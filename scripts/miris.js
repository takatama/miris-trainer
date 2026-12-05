import { parseArgs } from "node:util";
import { parseMoves } from "../src/engine/cube.js";
import { scramble } from "../src/engine/scramble.js";
import { solveScramble } from "../src/engine/solver.js";

const help = `使い方
  npm run miris -- scramble [--seed 42] [--length 25] [--json]
  npm run miris -- solve "R U R' F2" [--json]
  npm run miris -- solve --seed 42 [--length 25] [--json]
`;

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      seed: { type: "string" },
      length: { type: "string" },
      json: { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  const [command, ...input] = positionals;
  if (values.help || (!command && process.argv.length === 2)) {
    console.log(help);
  } else {
    if (command !== "scramble" && command !== "solve") throw new Error("scramble または solve を指定してください");
    if (command === "scramble" && input.length) throw new Error("scramble は回転列を受け取りません");
    if (input.length && (values.seed !== undefined || values.length !== undefined)) {
      throw new Error("回転列と生成オプションはどちらか一方を指定してください");
    }
    if ([values.seed, values.length].some(value => value !== undefined && !/^\d+$/.test(value))) {
      throw new Error("seed と length は10進整数で指定してください");
    }
    const generated = input.length ? { moves: parseMoves(input.join(" ")) } : scramble({
      seed: values.seed === undefined ? undefined : Number(values.seed),
      length: values.length === undefined ? undefined : Number(values.length),
    });
    if (command === "scramble") {
      console.log(values.json ? JSON.stringify(generated) : generated.moves.join(" "));
    } else {
      const { history, stages, actions, cube } = solveScramble(generated.moves);
      if (values.json) {
        console.log(JSON.stringify({
          version: 1, seed: generated.seed ?? null, scramble: generated.moves,
          actions, stages, history, final: cube.snapshot(),
        }, null, 2));
      } else {
        console.log(`スクランブル ${generated.moves.join(" ")}`);
        for (const { step, reason, operations } of history) {
          console.log(`[${step}] ${reason} ${operations.map(item => item.token).join(" ")}`.trimEnd());
        }
        console.log(`全面完成（${actions}件の判断）`);
      }
    }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

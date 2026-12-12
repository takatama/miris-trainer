import { defineConfig } from "vite";
import { randomUUID } from "node:crypto";
import { rename, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { verifyCampaign } from "./src/scenarios/model.js";

const entry = path => fileURLToPath(new URL(path, import.meta.url));
const endpoint = "/__api/scenarios";
const local = host => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host ?? "");

export function scenarioSave(campaignPath = entry("./src/scenarios/campaign.json")) {
  return {
    name: "miris-local-scenario-save",
    apply: "serve",
    configureServer({middlewares}) {
      middlewares.use(async (request,response,next) => {
        if (request.url !== endpoint) return next();
        function send(status, body) {
          response.writeHead(status, {"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
          response.end(JSON.stringify(body));
        }
        if (request.method !== "POST") return send(405,{error:"POST を使ってください"});
        const host = request.headers.host;
        const origin = request.headers.origin;
        if (!["127.0.0.1","::1","::ffff:127.0.0.1"].includes(request.socket.remoteAddress) || !local(host) || (origin && origin !== `http://${host}` && origin !== `https://${host}`)) {
          return send(403,{error:"保存はローカル開発サーバーから実行してください"});
        }
        if (!request.headers["content-type"]?.toLowerCase().startsWith("application/json")) {
          return send(415,{error:"JSON を送信してください"});
        }
        let campaign;
        try {
          let size = 0;
          const chunks = [];
          for await (const chunk of request.iterator({destroyOnReturn:false})) {
            size += chunk.length;
            if (size > 512*1024) { request.resume(); return send(413,{error:"シナリオが大きすぎます"}); }
            chunks.push(chunk);
          }
          campaign = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          verifyCampaign(campaign);
        } catch (error) {
          return send(422,{error:error.message});
        }
        const temporary = `${campaignPath}.${randomUUID()}.tmp`;
        try {
          await writeFile(temporary,JSON.stringify(campaign,null,2)+"\n",{flag:"wx"});
          await rename(temporary,campaignPath);
          send(200,{saved:true});
        } catch {
          await rm(temporary,{force:true}).catch(() => {});
          send(500,{error:"シナリオファイルへの書き込みに失敗しました"});
        }
      });
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [scenarioSave()],
  build: {
    rollupOptions: {
      input: { lab: entry("./lab/index.html"), root: entry("./index.html"), ja: entry("./ja/index.html"), en: entry("./en/index.html") },
    },
  },
});

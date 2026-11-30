import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import { createApp, type AppContext } from "./app.js";
import { loadConfig } from "./config.js";
import { registerRoutes } from "./routes/index.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

export function buildServer(ctx: AppContext) {
  const app = Fastify({
    logger: { level: process.env.LOG_LEVEL ?? "info" },
  });

  // Preserve the raw body so webhook signatures can be verified byte-for-byte.
  app.addContentTypeParser("application/json", { parseAs: "buffer" }, (req, body, done) => {
    req.rawBody = body as Buffer;
    if (body.length === 0) return done(null, undefined);
    try {
      done(null, JSON.parse(body.toString("utf8")));
    } catch (err) {
      done(err as Error, undefined);
    }
  });

  registerRoutes(app, ctx);

  // Serve the built dashboard if it has been compiled.
  const webDist = resolve(__dirname, "../../web/dist");
  if (existsSync(webDist)) {
    app.register(fastifyStatic, { root: webDist });
  }

  return app;
}

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const config = loadConfig();
  const ctx = createApp(config);
  const app = buildServer(ctx);
  app
    .listen({ port: config.PORT, host: "0.0.0.0" })
    .then((address) => app.log.info(`reviewpilot API listening on ${address}`))
    .catch((err) => {
      app.log.error(err);
      process.exit(1);
    });
}

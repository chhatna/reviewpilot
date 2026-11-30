import Fastify from "fastify";
import { loadConfig } from "./config.js";

export function buildServer() {
  const app = Fastify({
    logger: {
      level: process.env.LOG_LEVEL ?? "info",
    },
  });

  app.get("/health", async () => ({ status: "ok", service: "reviewpilot" }));

  return app;
}

// Only start listening when run directly, not when imported by tests.
const isMain = process.argv[1] && import.meta.url === `file://${process.argv[1].replace(/\\/g, "/")}`;
if (isMain) {
  const config = loadConfig();
  const app = buildServer();
  app
    .listen({ port: config.PORT, host: "0.0.0.0" })
    .then((address) => app.log.info(`reviewpilot API listening on ${address}`))
    .catch((err) => {
      app.log.error(err);
      process.exit(1);
    });
}

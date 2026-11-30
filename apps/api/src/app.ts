import type { Config } from "./config.js";
import { Store } from "./db/store.js";
import { createProvider } from "./engine/llm/index.js";
import { OctokitGateway } from "./github/octokit.js";
import { ReviewService } from "./service/review-service.js";
import type { GitHubGateway } from "./github/gateway.js";

export interface AppContext {
  config: Config;
  store: Store;
  gateway: GitHubGateway;
  service: ReviewService;
}

/** Build the fully-wired application context from configuration. */
export function createApp(
  config: Config,
  overrides: { store?: Store; gateway?: GitHubGateway } = {},
): AppContext {
  const store = overrides.store ?? new Store(config.DATABASE_PATH);
  const gateway = overrides.gateway ?? new OctokitGateway({ token: config.GITHUB_TOKEN });
  const provider = createProvider(config);
  const service = new ReviewService({ gateway, provider, store });
  return { config, store, gateway, service };
}

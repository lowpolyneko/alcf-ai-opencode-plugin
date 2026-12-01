import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const DEFAULT_TOKEN_HELPER = ["uvx", "alcf-ai", "auth", "get-access-token"];
const DEFAULT_TTL_MS = 60 * 1000;
const TOKEN_HELPER_TIMEOUT_MS = 30 * 1000;
const DEFAULT_PROVIDER_PREFIX = "alcf-inference-service-";

/**
 * Builds a token getter that caches the helper's output.
 *
 * Options:
 *   tokenHelper: string[]  Command + args that print an access token on stdout.
 *   ttlMs: number         How long a fetched token is reused. Default: 60 s.
 */
const makeTokenProvider = (options = {}) => {
  const tokenHelper =
    Array.isArray(options.tokenHelper) && options.tokenHelper.length > 0
      ? options.tokenHelper
      : DEFAULT_TOKEN_HELPER;
  const ttlMs =
    typeof options.ttlMs === "number" ? options.ttlMs : DEFAULT_TTL_MS;
  let cached = { token: "", expiresAt: 0 };

  return async () => {
    if (!cached.token || Date.now() >= cached.expiresAt) {
      try {
        const { stdout } = await execFileAsync(
          tokenHelper[0],
          tokenHelper.slice(1),
          {
            encoding: "utf8",
            timeout: TOKEN_HELPER_TIMEOUT_MS,
          },
        );
        const value = stdout.trim();
        if (!value) throw new Error("the helper returned an empty token");
        cached = { token: value, expiresAt: Date.now() + ttlMs };
      } catch (cause) {
        throw new Error(
          `ALCF AI token refresh failed using "${tokenHelper[0]}". ` +
            "Run the configured tokenHelper manually and check your ALCF AI login.",
          { cause },
        );
      }
    }
    return cached.token;
  };
};

const getProviderRegex = (options = {}) => {
  const source =
    typeof options.providerPrefix === "string" && options.providerPrefix.length > 0
      ? options.providerPrefix
      : DEFAULT_PROVIDER_PREFIX;
  try {
    return new RegExp(`^(?:${source})`);
  } catch (cause) {
    throw new Error(`Invalid providerPrefix regex "${source}"`, { cause });
  }
};

/** V1 entrypoint: OpenCode 1 calls this and uses the returned hooks. */
const server = async (_input, options = {}) => {
  const token = makeTokenProvider(options);
  const providerRegex = getProviderRegex(options);

  return {
    "chat.headers": async (input, output) => {
      if (!providerRegex.test(input.model.providerID)) return;
      output.headers.Authorization = `Bearer ${await token()}`;
    },
  };
};

/** V2 entrypoint: OpenCode 2 calls this with its plugin context. */
const setup = async (ctx) => {
  const options = ctx.options ?? {};
  const token = makeTokenProvider(options);
  const providerRegex = getProviderRegex(options);

  // The provider applies its apiKey after model.request, so the native HTTP
  // hook is the layer that can replace the Authorization header.
  await ctx.session.hook("http.request", async (event) => {
    if (!providerRegex.test(event.model.providerID)) return;
    event.request.headers.set("Authorization", `Bearer ${await token()}`);
  });
};

export default {
  id: "alcf-ai-opencode-plugin",
  setup,
  server,
};

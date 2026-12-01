# alcf-ai-opencode-plugin

[opencode](https://opencode.ai) plugin that refreshes an ALCF AI access token
and injects it into requests sent to ALCF inference providers
(`alcf-inference-service-*`).

`alcf-ai agent configure opencode` registers this plugin for you.

OpenCode 2 (native `plugins` array):

```json
{
  "plugins": [
    {
      "package": "alcf-ai-opencode-plugin",
      "options": {
        "tokenHelper": ["alcf-ai", "auth", "get-access-token"],
        "providerIdPattern": "alcf-.*"
      }
    }
  ]
}
```

OpenCode 1 (`plugin` array with a package-and-options tuple):

```json
{
  "plugin": [
    [
      "alcf-ai-opencode-plugin",
      { "tokenHelper": ["alcf-ai", "auth", "get-access-token"] }
    ]
  ]
}
```

Both entrypoints live in one package: OpenCode 1 calls `server()`, OpenCode 2
calls `setup(ctx)`. No option changes between them.

## Options

| Option              | Type       | Default                                          | Description                                                             |
| ------------------- | ---------- | ------------------------------------------------ | ----------------------------------------------------------------------- |
| `tokenHelper`       | `string[]` | `["uvx", "alcf-ai", "auth", "get-access-token"]` | Command that prints an access token on stdout.                          |
| `ttlMs`             | `number`   | `60000`                                          | How long a fetched token is reused before the helper runs again (60 s). |
| `providerIdPattern` | `string`   | `"alcf-inference-service-.*"`                    | Regular expression matched against the entire provider ID.              |

The value is a JavaScript regular expression matched against the entire provider
ID. For example, `"providerIdPattern": "alcf-.*"` matches IDs beginning with
`alcf-`; use `"alcf-(?:s|m)"` to match only `alcf-s` and `alcf-m`. Empty or
non-string values use the default pattern. Invalid regular expressions throw
during plugin initialization.

The helper silently refreshes the token using the Globus refresh token stored
by `alcf-ai auth login`.

Helper commands time out after 30 seconds. If the helper fails or returns an
empty token, the plugin reports an actionable error and preserves the original
failure as its cause.

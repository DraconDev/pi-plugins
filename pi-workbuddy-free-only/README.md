# pi-workbuddy-free-only

Hides WorkBuddy's paid models in Pi so only the free ones remain selectable in `/model`, `Ctrl+P` cycling, `/scoped-models`, and RPC model lists.

## Why

The `workbuddy` provider publishes its whole account catalog (31 models at the time of writing) with no allowlist. Most entries cost credits or are Pro-only. The free ones are the zero-credit promos advertised in WorkBuddy's `/v3/config`:

| model id | promo | ends |
|---|---|---|
| `deepseek-v4.1-flash` | 0x credits ("Free now") | 2026-12-14 |
| `hy4flash-free` | 0x credits (daily free allowance) | 2026-12-31 |

## Install

Already registered in `~/.pi/agent/settings.json` as:

```
../../Dev/pi-plugins/pi-workbuddy-free-only
```

Remove that entry to uninstall. Runs after `npm:pi-workbuddy` in load order, which does not matter: it filters availability, not provider registrations.

## Configuration

| env var | default | purpose |
|---|---|---|
| `PI_WORKBUDDY_FREE_MODELS` | `deepseek-v4.1-flash,hy4flash-free` | comma-separated allowlist of workbuddy model ids |
| `PI_WORKBUDDY_FREE_ONLY` | unset | set to `0` to disable filtering without uninstalling |

The allowlist is ID based, so a promo ending does not drop its model automatically — update the env var or the default list when WorkBuddy changes offers.

## Verify

```sh
printf '{"type":"get_available_models"}\n' | pi --mode rpc | grep -o '"provider":"workbuddy","id":"[^"]*"'
```

Inside a session, `/workbuddy-free` reports the allowlist, visible count, and whether the runtime filter is active.

## Limitations

- `pi --list-models` prints the static catalog and is unaffected.
- An explicit `--model workbuddy/<paid-id>` still resolves; the server then rejects it (HTTP 400 / code 11158 for Pro-only models). The filter is a picker/cycling convenience, not an entitlement boundary.
- The filter patches `ctx.modelRegistry.runtime.getAvailableSnapshot()` / `getAvailable()`, feature-detected and re-applied if another extension replaces them. Same technique as `pi-stale-model-filter`; if Pi changes that internal surface, `/workbuddy-free` reports `Runtime filter: unavailable` and nothing is hidden.

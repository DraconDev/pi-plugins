/**
 * pi-workbuddy-free-only
 *
 * Keeps only WorkBuddy's free models visible in Pi, so the paid entries never
 * show up in /model, Ctrl+P cycling, /scoped-models, or RPC model lists.
 *
 * Default allowlist: deepseek-v4.1-flash, hy4flash-free (the 0x credit promos
 * advertised by WorkBuddy's /v3/config).
 *
 *   PI_WORKBUDDY_FREE_MODELS=id1,id2   override the allowlist
 *   PI_WORKBUDDY_FREE_ONLY=0           disable filtering entirely
 *
 * /workbuddy-free  -> report status, allowlist, and hidden model count
 *
 * How it works
 * ────────────
 * Pi's public per-provider `filterModels` hook only appends to a provider that
 * is registered in the same composition, so this extension instead filters the
 * availability arrays that the pickers actually consume: the runtime
 * `getAvailableSnapshot()` and `getAvailable()` methods behind
 * `ctx.modelRegistry`. The same technique as pi-stale-model-filter, but scoped
 * to one provider and one allowlist. Everything is feature-detected, and the
 * patch is re-applied if another extension replaces either method.
 *
 * Filtering is ID based. A promo ending does not remove its model; edit the
 * allowlist (or set PI_WORKBUDDY_FREE_MODELS) when WorkBuddy changes offers.
 */

const PROVIDER = "workbuddy";
const DEFAULT_FREE_MODELS = ["deepseek-v4.1-flash", "hy4flash-free"];
const STATE = Symbol.for("pi-workbuddy-free-only/state");

/** Current allowlist, or null when filtering is switched off. */
function freeModels() {
  if (process.env.PI_WORKBUDDY_FREE_ONLY === "0") return null;
  const raw = process.env.PI_WORKBUDDY_FREE_MODELS;
  const ids = (raw && raw.trim() ? raw.split(",") : DEFAULT_FREE_MODELS)
    .map((id) => id.trim())
    .filter(Boolean);
  return new Set(ids);
}

function filterAvailability(models) {
  const free = freeModels();
  if (!free || !Array.isArray(models)) return models;
  return models.filter((model) => model?.provider !== PROVIDER || free.has(model.id));
}

function installAvailabilityFilter(registry) {
  const runtime = registry?.runtime;
  if (
    !runtime ||
    typeof runtime.getAvailableSnapshot !== "function" ||
    typeof runtime.getAvailable !== "function"
  ) {
    return false;
  }

  let state = runtime[STATE];
  if (!state) {
    const originalSnapshot = runtime.getAvailableSnapshot.bind(runtime);
    const originalAvailable = runtime.getAvailable.bind(runtime);
    const created = {};
    created.snapshotWrapper = function () {
      return filterAvailability(originalSnapshot());
    };
    created.availableWrapper = async function (providerId, options) {
      return filterAvailability(await originalAvailable(providerId, options));
    };
    runtime.getAvailableSnapshot = created.snapshotWrapper;
    runtime.getAvailable = created.availableWrapper;
    Object.defineProperty(runtime, STATE, { value: created, configurable: true });
    state = created;
  } else {
    if (runtime.getAvailableSnapshot !== state.snapshotWrapper) {
      const current = runtime.getAvailableSnapshot.bind(runtime);
      state.snapshotWrapper = function () {
        return filterAvailability(current());
      };
      runtime.getAvailableSnapshot = state.snapshotWrapper;
    }
    if (runtime.getAvailable !== state.availableWrapper) {
      const current = runtime.getAvailable.bind(runtime);
      state.availableWrapper = async function (providerId, options) {
        return filterAvailability(await current(providerId, options));
      };
      runtime.getAvailable = state.availableWrapper;
    }
  }
  return true;
}

function summarize(registry) {
  const free = freeModels();
  const catalog = (registry?.getAll?.() ?? []).filter((model) => model.provider === PROVIDER);
  const visible = free
    ? catalog.filter((model) => free.has(model.id))
    : catalog;
  return {
    enabled: Boolean(free),
    allowlist: free ? [...free] : [],
    catalog: catalog.length,
    visible: visible.map((model) => model.id),
    hidden: catalog.length - visible.length,
  };
}

export default async function workbuddyFreeOnly(pi) {
  let installed = false;

  pi.on("session_start", async (_event, ctx) => {
    if (!freeModels()) return;
    installed = installAvailabilityFilter(ctx.modelRegistry);
    try {
      await ctx.modelRegistry.refresh({ allowNetwork: false });
    } catch {
      // A refresh failure must not break the session; the allowlist still applies.
    }
  });

  pi.registerCommand("workbuddy-free", {
    description: "Show WorkBuddy free-only model filtering status",
    handler: async (_args, ctx) => {
      const notify = ctx.ui?.notify?.bind(ctx.ui) ?? (() => {});
      const status = summarize(ctx.modelRegistry);
      if (!status.enabled) {
        notify("WorkBuddy free-only filter is disabled (PI_WORKBUDDY_FREE_ONLY=0).", "info");
        return;
      }
      notify(
        `WorkBuddy free-only: ${status.visible.length}/${status.catalog} visible` +
          ` (hidden ${status.hidden}). Allowlist: ${status.allowlist.join(", ")}.` +
          ` Runtime filter: ${installed ? "active" : "unavailable"}.`,
        installed ? "info" : "warning",
      );
    },
  });
}

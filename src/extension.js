import { createAttrChartsExtensionTools, installAttrChartsExtensionTools } from "./extension-tools.js";
import { createLifecycle } from "./lifecycle.js";
import { createAttrIndex } from "./data/attrs.js";
import { createComments } from "./data/comments.js";
import { createLoader } from "./data/load.js";
import { startMount } from "./mount.js";
import { createSettingsPanel, getChartDefaults, initializeSettings } from "./settings.js";

const COMMAND_LABEL = "Attribute Charts: Refresh all charts";
const VERSION_FLAG = "__ROAM_ATTR_CHARTS_VERSION";
const VERSION = typeof __RAC_VERSION__ === "string" ? __RAC_VERSION__ : "development";

let activeLifecycle = null;

export async function onload({ extensionAPI }) {
  if (!extensionAPI) throw new TypeError("Roam did not provide extensionAPI");
  if (activeLifecycle) await activeLifecycle.dispose();

  const lifecycle = createLifecycle();
  activeLifecycle = lifecycle;
  try {
    const roam = globalThis.roamAlphaAPI;
    await initializeSettings(extensionAPI);
    await lifecycle.settingsPanel(extensionAPI, createSettingsPanel());

    const asyncQ = roam.data.async?.q;
    const q = asyncQ
      ? (query, ...inputs) => roam.data.async.q(query, ...inputs)
      : (query, ...inputs) => roam.data.q(query, ...inputs);
    const loader = createLoader({ q, pageTitleToDate: roam.util.pageTitleToDate });

    const attrIndex = createAttrIndex({ q });
    const comments = createComments({ q, addComment: (args) => roam.data.block.addComment(args) });

    const mount = startMount({
      api: roam,
      loader,
      attrIndex,
      comments,
      getDefaults: () => getChartDefaults(extensionAPI),
      lifecycle,
    });
    lifecycle.add(mount.unmountAll);
    await mount.ready;

    await lifecycle.command(extensionAPI.ui.commandPalette, {
      label: COMMAND_LABEL,
      callback: () => mount.refreshAll(),
    });

    if (typeof globalThis.window !== "undefined") {
      const reg = createAttrChartsExtensionTools({
        roam,
        q,
        loader,
        getDefaults: () => getChartDefaults(extensionAPI),
        version: VERSION,
      });
      lifecycle.add(installAttrChartsExtensionTools(globalThis.window, reg));
    }

    globalThis[VERSION_FLAG] = VERSION;
    lifecycle.add(() => { delete globalThis[VERSION_FLAG]; });
    console.info(`[attr-charts] Loaded v${VERSION}`);
  } catch (error) {
    if (activeLifecycle === lifecycle) activeLifecycle = null;
    await lifecycle.dispose().catch((cleanupError) => console.error(cleanupError));
    throw error;
  }

  // Roam invokes this cleanup immediately before onunload.
  return async () => {
    if (activeLifecycle === lifecycle) activeLifecycle = null;
    await lifecycle.dispose();
  };
}

export async function onunload() {
  const lifecycle = activeLifecycle;
  activeLifecycle = null;
  if (lifecycle) await lifecycle.dispose();
  console.info("[attr-charts] Unloaded");
}

export default { onload, onunload };

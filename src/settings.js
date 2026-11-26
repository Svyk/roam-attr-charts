export const SETTING_IDS = Object.freeze({
  defaultRange: "default-range",
  defaultKind: "default-kind",
});

const DEFAULTS = Object.freeze({ range: "30d", kind: "spark" });

export async function initializeSettings(extensionAPI) {
  if (extensionAPI.settings.canSet === false) return;
  if (extensionAPI.settings.get(SETTING_IDS.defaultRange) == null) {
    await extensionAPI.settings.set(SETTING_IDS.defaultRange, DEFAULTS.range);
  }
  if (extensionAPI.settings.get(SETTING_IDS.defaultKind) == null) {
    await extensionAPI.settings.set(SETTING_IDS.defaultKind, DEFAULTS.kind);
  }
}

export function getChartDefaults(extensionAPI) {
  const range = extensionAPI.settings.get(SETTING_IDS.defaultRange);
  const kind = extensionAPI.settings.get(SETTING_IDS.defaultKind);
  return {
    range: typeof range === "string" && range.trim() ? range.trim() : DEFAULTS.range,
    kind: typeof kind === "string" && kind ? kind : DEFAULTS.kind,
  };
}

export function createSettingsPanel() {
  return {
    tabTitle: "Attribute Charts",
    settings: [
      {
        id: SETTING_IDS.defaultRange,
        name: "Default range",
        description: "Range used when a chart names none, such as 30d, 12w, 6m, 1y or all.",
        action: { type: "input", placeholder: DEFAULTS.range },
      },
      {
        id: SETTING_IDS.defaultKind,
        name: "Default kind",
        description: "Chart kind used when a chart names none.",
        action: { type: "select", items: ["spark", "line", "area", "bar", "dots"] },
      },
    ],
  };
}

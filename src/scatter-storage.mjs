import { defaultScatterSettings, labels } from "./scatter.mjs";

export const scatterStorageKey = "lora-workshop/scatter/v1";
export function emptyScatter() {
  return {
    version: 1,
    settings: defaultScatterSettings(),
    presets: [],
    result: null,
  };
}

function validSettings(s) {
  if (
    !s ||
    typeof s.base !== "string" ||
    !["emitLength", "useBase", "combined"].every(
      (k) => typeof s[k] === "boolean",
    )
  )
    return false;
  const ranges = [
    "sections",
    "hair",
    "lengths",
    "frames",
    "outfits",
    "backgrounds",
    "poses",
  ];
  return (
    ranges.every(
      (k) =>
        Array.isArray(s[k]) && s[k].every((id) => Object.hasOwn(labels[k], id)),
    ) &&
    Object.hasOwn(labels.emotion, s.emotion) &&
    Number.isInteger(s.count) &&
    s.count >= 1 &&
    s.count <= 200
  );
}

export function readScatter(text) {
  if (text === null) return emptyScatter();
  const data = JSON.parse(text);
  const r = data?.result;
  if (
    data?.version !== 1 ||
    !validSettings(data.settings) ||
    !Array.isArray(data.presets) ||
    !data.presets.every(
      (p) => typeof p?.name === "string" && validSettings(p.settings),
    ) ||
    !(
      r === null ||
      (r &&
        validSettings(r.settings) &&
        typeof r.seed === "string" &&
        Array.isArray(r.warnings) &&
        r.warnings.every((w) => typeof w === "string") &&
        Array.isArray(r.rows) &&
        r.rows.length === r.settings.count &&
        r.rows.every(
          (row) =>
            row &&
            typeof row.delta === "string" &&
            row.attributes &&
            typeof row.attributes === "object",
        ))
    )
  ) {
    throw new Error("保存形式を読み込めません。");
  }
  return data;
}

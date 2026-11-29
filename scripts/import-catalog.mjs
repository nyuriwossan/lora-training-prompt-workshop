// Run with Node 24 and a directory containing the six pinned source checkouts.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { pathToFileURL } from "node:url";
const root = path.resolve(process.argv[2] || "../references");
const catalog = {},
  sources = [];
let source;
function file(repo, filename) {
  const dir = path.join(root, repo);
  const head = fs.readFileSync(path.join(dir, ".git/HEAD"), "utf8").trim();
  const sha = head.startsWith("ref: ")
    ? fs.readFileSync(path.join(dir, ".git", head.slice(5)), "utf8").trim()
    : head;
  source = {
    repository: "https://github.com/nyuriwossan/" + repo,
    file: filename,
    sha,
    counts: {},
    license: "リポジトリ直下にLICENSEなし。制作者指定の辞書。",
  };
  sources.push(source);
  return path.join(dir, filename);
}
function add(field, label, id, ja, tag, extras = {}) {
  if (!id || !tag) return;
  const category = (catalog[field] ||= { label, choices: [] });
  if (category.choices.some((x) => x.key === id || x.promptText === tag))
    return;
  category.choices.push({ key: id, labelJa: ja, promptText: tag, ...extras });
  source.counts[field] = (source.counts[field] || 0) + 1;
}
function script(repo, name, context = {}) {
  const window = context;
  vm.runInNewContext(fs.readFileSync(file(repo, name), "utf8"), {
    window,
    globalThis: window,
  });
  return window;
}
const fields = [
  "genderPresentation",
  "ageImpression",
  "faceShape",
  "eyeShape",
  "skinTone",
  "hairLength",
  "bangs",
  "parting",
  "sideHair",
  "nape",
  "baseCut",
  "hairTexture",
  "hairColor",
];
for (const name of ["basic-face", "eyes", "skin-body", "hair"]) {
  script("character-appearance-prompt-workshop", "data/" + name + ".js", {
    CAW: {
      data: {
        addField(meta, rows) {
          if (!fields.includes(meta.id)) return;
          for (const row of rows) {
            const [id, ja, tag] = row.split("|");
            if (
              ["ponytail", "low_ponytail", "bun", "braid"].includes(id) &&
              meta.id === "baseCut"
            )
              add("arrangement", "結び方", id, ja, tag);
            else add(meta.id, meta.labelJa, id, ja, tag);
          }
        },
      },
    },
  });
}
const outfit = script("outfit-prompt-workshop", "data/garments.js").CPW.data;
for (const x of outfit.garments)
  add("outfit", "衣装", x.id, x.labelJa, x.shortPrompt, {
    natural: x.detailedPrompt,
    groups: [x.category, ...(x.tags || [])],
    worlds: x.recommendedWorldviews || [],
  });
const outfits = script("outfit-prompt-workshop", "data/presets.js").CPW.data
  .presets;
for (const x of outfits) {
  const g = outfit.garments.find((g) => g.id === x.patch.garment?.subtype);
  if (g)
    add(
      "outfit",
      "衣装",
      "preset_" + x.id,
      x.labelJa,
      [
        g.shortPrompt,
        x.patch.materials?.primary?.replaceAll("_", " "),
        x.patch.palette?.primary?.replaceAll("_", " "),
      ]
        .filter(Boolean)
        .join(", "),
      { groups: ["preset", x.group], worlds: g.recommendedWorldviews || [] },
    );
}
for (const [name, group, id, label] of [
  ["materials", "materials", "fabric", "衣装の素材"],
  ["decorations", "decorationDensity", "ornament", "衣装の装飾量"],
]) {
  const values = script("outfit-prompt-workshop", "data/" + name + ".js").CPW
    .data[group];
  for (const x of values)
    add(id, label, x.id, x.labelJa, x.shortPrompt, {
      natural: x.detailedPrompt,
      worlds: x.recommendedWorldviews || [],
    });
}
const additions = fs.readFileSync(
  file("outfit-prompt-workshop", "data/costume-expansion.js"),
  "utf8",
);
for (const line of additions.split("\n")) {
  const m = line.match(
    /^    g\('([^']+)', '([^']+)', '([^']+)', '([^']+)', '([^']+)', \[([^\]]*)\], \[([^\]]*)\]/,
  );
  if (
    !m ||
    ![
      "track_suit",
      "cycling_kit",
      "ski_race_suit",
      "fencing_uniform",
      "deel",
      "woven_poncho",
      "martial_arts_gi",
    ].includes(m[1])
  )
    continue;
  const tags = (s) => [...s.matchAll(/'([^']+)'/g)].map((v) => v[1]);
  add("outfit", "衣装", m[1], m[2], m[4], {
    natural: m[5],
    groups: [m[3], ...tags(m[6])],
    worlds: tags(m[7]).map((w) => (w === "desert_fantasy" ? "desert" : w)),
  });
}
const colors = script("outfit-prompt-workshop", "data/colors.js").CPW.data
  .colors;
for (const x of colors.filter((x) =>
  [
    "pure_white",
    "charcoal_gray",
    "deep_navy",
    "sky_blue",
    "sand_beige",
    "olive",
    "khaki",
    "burgundy",
    "crimson",
    "lavender",
  ].includes(x.id),
)) {
  add("garmentColor", "衣装の色", x.id, x.labelJa, x.promptEn + " clothing", {
    natural: "clothing in " + x.promptEn,
  });
}
const poseFiles = {
  camera: {
    shotSizes: ["distance", "撮影距離"],
    elevations: ["angle", "アングル"],
  },
  composition: { placements: ["placement", "画面内配置"] },
  "head-gaze": { gazeDirections: ["gaze", "視線"] },
  postures: { postures: ["posture", "姿勢"] },
};
for (const [name, groups] of Object.entries(poseFiles)) {
  const data = script("pose-composition-workshop", "data/" + name + ".js").PCW
    .data;
  for (const [group, [id, label]] of Object.entries(groups))
    for (const x of data[group])
      add(id, label, x.id, x.labelJa, x.compact, { natural: x.detailed });
}
const scene = await import(
  pathToFileURL(
    file("character-scene-prompt-workshop", "dist/scene-options.mjs"),
  )
);
for (const [id, label, field] of [
  ["background", "背景", scene.placeField],
  ["expression", "表情", scene.faceField],
])
  for (const [key, x] of Object.entries(field.options)) {
    const world = {
      modernJapan: "modern",
      westernFantasy: "western_fantasy",
      desertFantasy: "desert",
    }[x.category];
    add(id, label, key, x.ja, x.tag, {
      natural: x.prose,
      groups: [x.subcategory || x.category],
      worlds: world
        ? [world]
        : x.subcategory === "fantasy"
          ? ["western_fantasy"]
          : [],
    });
  }
const { sceneData } = await import(
  pathToFileURL(
    file("background-prompt-workshop", "app/lib/background-data.ts"),
  )
);
for (const x of sceneData.stages.filter(
  (x) =>
    x.group?.startsWith("japanese_") ||
    ["space_station", "deep_space"].includes(x.id),
))
  add("background", "背景", x.id, x.label, x.tag || x.en, {
    natural: x.en,
    groups: [x.group],
    worlds: [x.group.startsWith("japanese_") ? "japanese" : "sci_fi"],
  });
for (const [id, label] of Object.entries({
  eras: "時代",
  architecture: "建築様式",
  times: "時間帯",
  seasons: "季節",
  weather: "天候",
  primaryLights: "照明",
  densities: "描き込み量",
  environmentTypes: "室内・屋外",
}))
  for (const x of sceneData[id])
    add(id, label, x.id, x.label, x.tag || x.en, { natural: x.en });
const poses = fs.readFileSync(
  file("bishounen-prompt-gacha", "src/data/pose.ts"),
  "utf8",
);
for (const line of poses.split("\n")) {
  const m = line.match(
    /^  p\('([^']+)', '([^']+)', '([^']+)', '([^']+)', \d+, (\d+)/,
  );
  if (
    !m ||
    ![
      "looking_back",
      "pointing",
      "beckoning",
      "casting_spell",
      "seiza",
      "floating",
      "throne_lounge",
      "hand_on_neck",
    ].includes(m[1])
  )
    continue;
  add("action", "動作", m[1], m[2], m[3], {
    minFrame: Number(m[5]),
    groups: [m[4]],
    worlds: /'japan'/.test(line)
      ? ["japanese"]
      : line.includes("worlds:")
        ? ["western_fantasy"]
        : [],
  });
}
const worldSource = fs.readFileSync(
  file("bishounen-prompt-gacha", "src/data/worlds.ts"),
  "utf8",
);
const worldIds = {
  modern: "modern",
  japanese_historical: "japanese",
  high_fantasy: "western_fantasy",
  near_future: "sci_fi",
  desert_fantasy: "desert",
  chinese_court: "chinese",
  european_court: "historical_western",
  dark_fantasy: "dark_fantasy",
};
for (const line of worldSource.split("\n")) {
  const m = line.match(
    /^  o\('([^']+)', '([^']+)', (?:'([^']+)'|\[\]), .*?tags: \[([^\]]+)\], nat: '([^']+)'/,
  );
  if (m && worldIds[m[1]])
    add("world", "世界観", worldIds[m[1]], m[2], m[3] || m[5], {
      natural: m[5],
      sourceId: m[1],
      groups: [...m[4].matchAll(/'([^']+)'/g)].map((v) => v[1]),
    });
}
for (const [name, data] of [
  ["src/catalog.json", catalog],
  ["docs/data-manifest.json", sources],
])
  fs.writeFileSync(name, JSON.stringify(data, null, 2) + "\n");

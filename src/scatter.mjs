import {
  buildPrompt,
  choiceIndex,
  generatePlan,
  seededRandom,
  shuffle,
} from "./core.mjs";
import { compatible } from "./constraints.mjs";
import { makeCategories } from "./presets.mjs";
import { newStudio, studioCategories } from "./studio.mjs";

export const labels = {
  sections: {
    hair: "髪型",
    expression: "表情",
    outfit: "服装",
    background: "背景",
    distance: "構図",
    pose: "ポーズ",
  },
  lengths: { short: "短髪", shoulder: "中髪", long: "長髪" },
  hair: {
    bangs: "前髪",
    baseCut: "後ろ髪",
    arrangement: "結び方",
    hairTexture: "髪質",
    hairColor: "髪色",
  },
  emotion: {
    calm: "穏やか系",
    subtle: "控えめ感情",
    varied: "感情幅あり",
    balanced: "喜怒哀楽まんべんなく",
  },
  outfits: {
    modern: "現代服",
    fantasy: "ファンタジー",
    japanese: "和服",
    chinese: "中華風",
    uniform: "制服",
  },
  backgrounds: {
    simple: "シンプル背景中心",
    modern: "現代",
    fantasy: "ファンタジー",
    japanese: "和風",
    nature: "自然",
  },
  frames: {
    face_close_up: "顔アップ",
    upper_body: "上半身",
    waist_up: "腰上",
    full_body: "全身",
  },
  poses: {
    standing: "立つ",
    sitting: "座る",
    turn: "振り向く",
    motion: "軽い動き",
  },
};
export function defaultScatterSettings() {
  return {
    sections: ["hair"],
    lengths: ["long"],
    hair: ["bangs", "baseCut"],
    emitLength: true,
    emotion: "calm",
    outfits: ["modern"],
    backgrounds: ["simple"],
    frames: ["upper_body", "waist_up", "full_body"],
    poses: Object.keys(labels.poses),
    count: 12,
    useBase: false,
    base: "",
    combined: false,
  };
}
const dictionary = Object.fromEntries(studioCategories().map((c) => [c.id, c]));
const simpleBackdrops = makeCategories()
  .find((c) => c.id === "background")
  .choices.filter((x) => x.promptText.startsWith("plain "));
const emotions = {
  calm: [["neutral", "smile", "relief", "knowing", "shySmile"]],
  subtle: [["avert", "wry", "blush", "lower", "wist", "hesitant", "uncertain"]],
  varied: [
    ["beam", "blush", "cry", "glare", "gasp", "puzzled", "pout", "neutral"],
  ],
  balanced: [
    ["smile", "beam"],
    ["glare", "shout", "anger"],
    ["lower", "teary", "cry"],
    ["pleasantSurprise", "knowing", "bashfulSmile"],
  ],
};

function keys(id, requested) {
  return dictionary[id].choices.filter((x) => requested.includes(x.key));
}
const hasTag = (x, tag) => x.groups?.includes(tag);
const hasWorld = (x, world) => x.worlds?.includes(world);
const outfitGenres = {
  modern: (x) =>
    hasWorld(x, "modern") &&
    !hasTag(x, "uniform") &&
    (["daily", "casual", "cozy"].some((tag) => hasTag(x, tag)) ||
      [
        "trench_coat",
        "cocktail_dress",
        "preset_office_business",
        "preset_modern_basic",
      ].includes(x.key)),
  fantasy: (x) =>
    ["western_fantasy", "dark_fantasy"].includes(x.worlds?.[0]) ||
    (hasWorld(x, "western_fantasy") && hasTag(x, "formal")),
  japanese: (x) => hasTag(x, "wafuku"),
  chinese: (x) => hasTag(x, "chinese"),
  uniform: (x) => hasTag(x, "uniform"),
};
const backgroundGenres = {
  simple: (x) => hasTag(x, "simple"),
  modern: (x) => hasWorld(x, "modern"),
  fantasy: (x) =>
    x.worlds?.some((w) =>
      ["western_fantasy", "desert", "dark_fantasy"].includes(w),
    ),
  japanese: (x) => hasWorld(x, "japanese"),
  nature: (x) =>
    hasTag(x, "wilds") ||
    [
      "garden",
      "forest",
      "jpBotanicalGarden",
      "dfDunes",
      "dfOasis",
      "japanese_garden",
    ].includes(x.key),
};

// Give each chosen genre a turn before cycling its candidates. A large source
// dictionary must not crowd out a smaller genre (e.g. modern clothes vs. kimono).
function weightedChoices(buckets, count, random) {
  const pools = buckets.filter((b) => b.length).map((b) => shuffle(b, random));
  const choices = new Map(
    pools.flat().map((x) => [x.id, { ...x, enabled: true, targetPercent: 0 }]),
  );
  if (!choices.size) return [];
  for (let i = 0; i < count; i++) {
    const pool = pools[i % pools.length];
    const candidate = pool[Math.floor(i / pools.length) % pool.length];
    choices.get(candidate.id).targetPercent++;
  }
  return [...choices.values()];
}

export function scatterDesign(settings, seed) {
  if (
    !Number.isInteger(settings.count) ||
    settings.count < 1 ||
    settings.count > 200
  )
    throw new Error("枚数は1〜200の整数で指定してください。");
  const cats = [];
  const maxConsecutive = {};
  const active = (id) => settings.sections.includes(id);
  const posture = (key, minFrame) =>
    keys("posture", [key]).map((x) => ({
      ...x,
      id: "action/" + key,
      minFrame,
    }));
  const poses = {
    standing: posture("standing", 0),
    sitting: posture("sitting", 0),
    turn: keys("action", ["looking_back"]),
    motion: [
      ...posture("walking", 4),
      ...keys("action", ["beckoning", "hand_on_neck", "pointing"]),
    ],
  };
  const poseOptions = settings.poses.flatMap((k) => poses[k]);
  const frameOptions = keys("distance", settings.frames);
  const lengths = keys("hairLength", settings.lengths);
  // Filter before computing quotas, so short-only cuts don't consume long-hair slots.
  function fits(id, choice, otherId, other) {
    return compatible(
      { [id]: choice.id, [otherId]: other.id },
      { [choice.id]: choice, [other.id]: other },
    );
  }
  function allowed(id, x) {
    if (id in labels.hair)
      return lengths.some((l) => fits(id, x, "hairLength", l));
    if (id === "distance" && active("pose"))
      return poseOptions.some((p) => fits(id, x, "action", p));
    if (id === "action" && active("distance"))
      return frameOptions.some((f) => fits(id, x, "distance", f));
    return true;
  }
  function add(id, buckets, { emit = true, avoidRepeat = false } = {}) {
    const choices = weightedChoices(
      buckets.map((b) => b.filter((x) => allowed(id, x))),
      settings.count,
      seededRandom(seed + "/" + id),
    ).map((x) => ({ ...x, includeInPrompt: emit }));
    if (!choices.length) {
      if (buckets.flat().length && ["distance", "action"].includes(id))
        throw new Error(
          "この構図では選んだポーズが見えません。撮影距離を広げるか、ポーズを変更してください。",
        );
      throw new Error(dictionary[id].label + "の範囲を1つ以上選んでください。");
    }
    const fixed = choices.length === 1;
    if (avoidRepeat && !fixed) maxConsecutive[id] = 1;
    cats.push({
      ...dictionary[id],
      enabled: true,
      mode: fixed ? "fixed" : "distributed",
      fixedChoiceId: choices[0].id,
      choices,
    });
  }
  if (active("hair")) {
    add("hairLength", [keys("hairLength", settings.lengths)], {
      emit: settings.emitLength,
    });
    for (const id of Object.keys(labels.hair).filter((k) =>
      settings.hair.includes(k),
    )) {
      add(id, [dictionary[id].choices], { avoidRepeat: id === "bangs" });
    }
    if (!settings.emitLength && !settings.hair.length)
      throw new Error("髪型から差分に含める要素を選んでください。");
  }
  if (active("expression"))
    add(
      "expression",
      emotions[settings.emotion].map((group) => keys("expression", group)),
      { avoidRepeat: true },
    );
  if (active("outfit"))
    add(
      "outfit",
      settings.outfits.map((g) =>
        dictionary.outfit.choices.filter(outfitGenres[g]),
      ),
      { avoidRepeat: true },
    );
  if (active("background")) {
    const buckets = settings.backgrounds.map((g) => {
      const group = dictionary.background.choices.filter(backgroundGenres[g]);
      return g === "simple" ? [...group, ...simpleBackdrops] : group;
    });
    // When mixed with locations, give the simple backdrop a majority share.
    if (settings.backgrounds.includes("simple") && buckets.length > 1) {
      const simple = buckets[settings.backgrounds.indexOf("simple")];
      buckets.push(...Array(buckets.length - 1).fill(simple));
    }
    add("background", buckets, { avoidRepeat: true });
  }
  if (active("distance"))
    add("distance", [keys("distance", settings.frames)], { avoidRepeat: true });
  if (active("pose")) {
    // Postures and actions are alternatives in this compact picker. Keep the
    // action metadata so the shared engine can check how much is visible.
    add(
      "action",
      settings.poses.map((k) => poses[k]),
    );
  }
  if (!cats.length) throw new Error("散らす項目を1つ以上選んでください。");
  return {
    categories: cats,
    outputOrder: cats.map((c) => c.id),
    constraints: {
      distributionMode: "ratio",
      maxConsecutive,
      forbiddenPairs: [],
    },
  };
}

export function generateScatter(settings, seed) {
  const design = scatterDesign(settings, seed);
  const { rows, warnings } = generatePlan({
    ...design,
    total: settings.count,
    seed,
  });
  const index = choiceIndex(design.categories);
  const state = { ...design, seed, captionSettings: { enabled: false } };
  // Store the emitted differences so restoring a batch never triggers a redraw.
  return {
    seed,
    settings: { ...settings, base: "", useBase: false, combined: false },
    warnings,
    rows: rows.map((row) => ({
      ...row,
      delta: buildPrompt(row, state, index).prompt,
    })),
  };
}
export function scatterText(delta, settings) {
  return settings.useBase && settings.combined && settings.base
    ? settings.base + "\n" + delta
    : delta;
}
export function scatterList(rows, settings, markdown = false) {
  const texts = rows.map((row) => scatterText(row.delta, settings));
  return markdown
    ? texts.map((t, i) => i + 1 + ". " + t.replaceAll("\n", "\n   ")).join("\n")
    : texts.join("\n\n");
}

export function scatterProject(batch, settings) {
  const studio = newStudio();
  const design = scatterDesign(batch.settings, batch.seed);
  const selected = new Map(design.categories.map((c) => [c.id, c]));
  const categories = studio.categories.map((c) => {
    const used = selected.get(c.id);
    if (!used) return { ...c, enabled: false, mode: "disabled" };
    const ids = new Set(used.choices.map((x) => x.id));
    return {
      ...used,
      choices: [
        ...used.choices.map((choice) => ({
          ...choice,
          targetPercent: (100 * choice.targetPercent) / batch.rows.length,
        })),
        ...c.choices
          .filter((x) => !ids.has(x.id))
          .map((x) => ({ ...x, enabled: false })),
      ],
    };
  });
  return {
    ...studio,
    ...design,
    categories,
    seed: batch.seed,
    projectName: "散らしプロンプト",
    profile: "自由設計",
    hairPreset: "自由設定",
    objective: { ...studio.objective, count: batch.rows.length },
    activeStep: 7,
    rawBase: settings.useBase && settings.combined ? settings.base : "",
    plan: batch.rows.map(({ delta, ...row }) => row),
    warnings: batch.warnings,
  };
}

import catalog from "./catalog.json" with { type: "json" };
import { createInitialState } from "./presets.mjs";

export const purposes = [
  "画風・絵柄",
  "線画",
  "塗り方・筆致",
  "画材・テクスチャ",
  "色彩・配色",
  "光・特殊効果",
  "キャラクター",
  "顔・顔立ち",
  "衣装・装飾",
  "ポーズ・構図",
  "複合・その他",
];
export const profiles = [
  "汎用画風",
  "美青年画風特化",
  "筆致・画材特化",
  "色彩特化",
  "光・特殊効果特化",
  "キャラクター特化",
  "顔・顔立ち特化",
  "衣装特化",
  "ポーズ・構図特化",
  "自由設計",
];
export const purposeProfiles = [0, 2, 2, 2, 3, 4, 5, 6, 7, 8, 9];
export const hairSets = [
  "前髪重点分散",
  "後ろ髪重点分散",
  "前髪・後ろ髪重点分散",
  "髪のシルエット全体を分散",
  "長さ固定・髪型分散",
  "髪色固定・髪型分散",
  "全属性分散",
  "自由設定",
];
export const generators = [
  "PixAI SDXL系",
  "PixAI Tsubaki系",
  "NovelAI",
  "ChatGPT画像生成",
  "その他のタグ系モデル",
  "その他の自然文系モデル",
  "自由指定",
];
export const destinations = [
  "PixAI Tsubaki.3",
  "PixAI SDXL系",
  "その他",
  "自由指定",
];
export const formats = [
  "汎用英語タグ",
  "英語自然文",
  "英語Markdown",
  "PixAI SDXL系",
  "PixAI Tsubaki系",
  "NovelAI向け",
  "日本語設定一覧",
];
export const hairFields = [
  "hairLength",
  "bangs",
  "parting",
  "baseCut",
  "arrangement",
  "hairTexture",
  "sideHair",
  "nape",
  "hairColor",
];
export const poseFields = [
  "distance",
  "angle",
  "bodyDirection",
  "gaze",
  "posture",
  "action",
  "placement",
  "expression",
];
const option = (key, labelJa, promptText) => ({ key, labelJa, promptText });
const definitions = {
  ...catalog,
  silhouette: {
    label: "衣装のシルエット",
    choices: [
      option("fitted", "体に沿う", "fitted clothing"),
      option("loose", "ゆったり", "loose-fitting clothing"),
      option("structured", "構築的", "structured garment silhouette"),
      option("draped", "ドレープ", "draped clothing"),
    ],
  },
  arrangement: {
    ...catalog.arrangement,
    choices: [
      option("loose", "下ろした髪", "hair worn loose"),
      ...catalog.arrangement.choices,
      option("half_up", "ハーフアップ", "half-up hairstyle"),
    ],
  },
  bodyDirection: {
    label: "身体の向き",
    choices: [
      option("front", "正面", "facing forward"),
      option("side", "横向き", "side view"),
      option("rear_three_quarter", "斜め後ろ", "rear three-quarter view"),
    ],
  },
  subject: {
    label: "被写体",
    choices: [
      option("person", "人物", "a person"),
      option("man", "成人男性", "a man in his twenties"),
      option("woman", "成人女性", "a woman in her twenties"),
      option("object", "静物", "a ceramic vase"),
      option("landscape", "風景", "a mountain landscape"),
    ],
  },
};
const recommended = {
  subject: ["person"],
  ageImpression: ["young_adult", "adult", "mature"],
  genderPresentation: ["feminine", "masculine", "androgynous"],
  hairLength: ["shoulder", "medium", "long"],
  bangs: ["none", "short", "wispy", "curtain", "side_swept", "straight"],
  baseCut: [
    "crop",
    "pixie",
    "mushroom",
    "layered_short",
    "wolf",
    "shag",
    "straight",
    "layered_long",
  ],
  background: [
    "jpCafeWindow",
    "jpResidentialStreet",
    "wfForest",
    "wfGrandHall",
    "tatami_room",
    "shinto_shrine",
    "plain",
    "garden",
  ],
  outfit: [
    "shirt_and_trousers",
    "hoodie_and_cargo",
    "kimono",
    "royal_uniform",
    "ball_gown",
  ],
  expression: ["smile", "neutral", "blush", "glare"],
  action: ["looking_back", "beckoning", "casting_spell", "seiza"],
  distance: ["headshot", "upper_body", "knee_up", "full_body"],
  world: ["modern", "western_fantasy", "japanese"],
};
export function studioCategories() {
  return Object.entries(definitions).map(([id, field]) => {
    const choices = field.choices.map((x, i) => {
      const enabled = recommended[id]?.includes(x.key) ?? i < 4;
      return {
        ...x,
        id: id + "/" + x.key,
        enabled,
        recommended: enabled,
        targetPercent: 1,
        minCount: 0,
        maxCount: null,
        promptWeight: 1,
        includeInPrompt: id !== "world",
      };
    });
    return {
      id,
      label: field.label,
      choices,
      mode: "disabled",
      enabled: false,
      fixedChoiceId: choices.find((x) => x.enabled)?.id || choices[0].id,
    };
  });
}
export function setRole(category, mode, key) {
  const choice = key ? category.choices.find((x) => x.key === key) : null;
  return {
    ...category,
    mode,
    enabled: mode !== "disabled",
    fixedChoiceId: choice?.id || category.fixedChoiceId,
    choices: choice
      ? category.choices.map((x) =>
          x.id === choice.id ? { ...x, enabled: true } : x,
        )
      : category.choices,
  };
}
export function applyProfile(
  state,
  profile,
  purpose = state.objective.primary,
) {
  if (profile === "自由設計")
    return {
      ...state,
      profile,
      objective: { ...state.objective, primary: purpose },
    };
  const roles = {
    distance: "distributed",
    outfit: "distributed",
    background: "distributed",
    expression: "distributed",
    bodyDirection: "distributed",
    bangs: "distributed",
    baseCut: "distributed",
    hairLength: "fixed",
    subject: "fixed",
  };
  const fixed = { subject: "person", hairLength: "long" };
  if (profile === "美青年画風特化") {
    fixed.subject = "man";
    roles.hairTexture = "distributed";
  }
  if (profile === "汎用画風") {
    Object.assign(roles, {
      genderPresentation: "distributed",
      ageImpression: "distributed",
      faceShape: "distributed",
    });
  }
  if (profile === "キャラクター特化") fixed.baseCut = "layered_long";
  if (profile === "キャラクター特化")
    Object.assign(roles, {
      faceShape: "fixed",
      bangs: "fixed",
      baseCut: "fixed",
      hairColor: "fixed",
      eyeShape: "fixed",
      angle: "distributed",
    });
  if (profile === "顔・顔立ち特化")
    Object.assign(roles, {
      faceShape: "fixed",
      eyeShape: "fixed",
      angle: "distributed",
    });
  if (profile === "衣装特化")
    Object.assign(roles, {
      outfit: "fixed",
      genderPresentation: "distributed",
      posture: "distributed",
    });
  if (profile === "ポーズ・構図特化")
    Object.assign(roles, {
      distance: "fixed",
      posture: "fixed",
      bodyDirection: "fixed",
      placement: "fixed",
    });
  if (["筆致・画材特化", "色彩特化", "光・特殊効果特化"].includes(profile)) {
    Object.assign(roles, {
      subject: "distributed",
      hairLength: "disabled",
      genderPresentation: "distributed",
      hairColor: "distributed",
      placement: "distributed",
    });
  }
  let categories = state.categories.map((c) => {
    let next = setRole(c, roles[c.id] || "disabled", fixed[c.id]);
    const mixed = c.id === "subject" && roles.subject === "distributed";
    const subset = mixed
      ? ["person", "object", "landscape"]
      : c.id === "distance" &&
        (profile === "顔・顔立ち特化"
          ? ["face_close_up", "headshot", "bust_shot"]
          : profile === "衣装特化"
            ? ["full_body", "knee_up"]
            : null);
    if (subset)
      next = {
        ...next,
        choices: next.choices.map((x) => ({
          ...x,
          enabled: subset.includes(x.key),
        })),
      };
    return next;
  });
  return {
    ...state,
    profile,
    categories,
    constraints: { ...state.constraints, worldMode: "個別指定" },
    objective: { ...state.objective, primary: purpose },
    worldMode: "個別指定",
    hairPreset: profile === "汎用画風" ? "前髪・後ろ髪重点分散" : "自由設定",
  };
}
export function applyHair(state, preset) {
  if (preset === "自由設定") return { hairPreset: preset };
  const index = hairSets.indexOf(preset);
  const groups = [
    ["bangs"],
    ["baseCut", "arrangement"],
    ["bangs", "baseCut"],
    hairFields.filter((id) => !["hairColor", "hairLength"].includes(id)),
    hairFields.filter((id) => !["hairLength", "hairColor"].includes(id)),
    hairFields.filter((id) => id !== "hairColor"),
    hairFields,
  ];
  return {
    hairPreset: preset,
    categories: state.categories.map((c) => {
      if (!hairFields.includes(c.id)) return c;
      if (
        (index === 4 && c.id === "hairLength") ||
        (index === 5 && c.id === "hairColor")
      )
        return setRole(c, "fixed");
      if (groups[index].includes(c.id)) return setRole(c, "distributed");
      return c.mode === "fixed" ? c : setRole(c, "disabled");
    }),
  };
}
export function newStudio() {
  const original = createInitialState("style");
  return applyProfile(
    {
      ...original,
      studio: true,
      projectName: "新しい画風LoRA",
      objective: { primary: purposes[0], secondary: "", count: 12 },
      categories: [
        ...studioCategories(),
        ...original.categories
          .filter((c) => !definitions[c.id])
          .map((c) => setRole(c, "disabled")),
      ],
      creator: generators[0],
      destination: destinations[0],
      format: formats[0],
      rawBase: "",
      rawNegative: "",
      environment: { ...original.environment, weightMode: "none" },
      contract: {
        required: [],
        primary: [],
        negative: [],
        constraints: [],
        review: [],
      },
      constraints: {
        ...original.constraints,
        maxConsecutive: {},
        distributionMode: "equal",
      },
      phrasePolicy: { ...original.phrasePolicy, learningTargetMemo: "" },
      record: { date: new Date().toISOString().slice(0, 10) },
      lab: {},
    },
    profiles[0],
  );
}

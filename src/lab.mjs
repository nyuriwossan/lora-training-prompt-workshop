import { buildPrompt, choiceIndex } from "./core.mjs";
export const variables = [
  "基本再現性",
  "強度",
  "トリガーワード",
  "髪色",
  "髪型",
  "性別表現",
  "年齢層",
  "衣装",
  "背景",
  "構図",
  "被写体",
  "モデル",
];
const axes = {
  髪色: "hairColor",
  髪型: "bangs",
  性別表現: "genderPresentation",
  年齢層: "ageImpression",
  衣装: "outfit",
  背景: "background",
  構図: "distance",
  被写体: "subject",
};
export const metrics = [
  "学習対象の再現性",
  "属性変更への追従性",
  "不要な特徴の固定化",
  "画質への影響",
  "構図への影響",
  "他のLoRAとの併用",
];
export function preferredAxis(state) {
  return (
    {
      "顔・顔立ち": "髪型",
      キャラクター: "衣装",
      "衣装・装飾": "構図",
      "色彩・配色": "被写体",
      "ポーズ・構図": "背景",
    }[state.objective.primary] || "強度"
  );
}
export function typicalValues(axis) {
  return (
    {
      髪色: "black hair,silver hair",
      髪型: "blunt bangs,side-swept bangs",
      性別表現: "masculine appearance,feminine appearance",
      年齢層: "young adult,mature person",
      衣装: "casual shirt,formal suit",
      背景: "plain backdrop,garden",
      構図: "headshot,full body",
      被写体: "a person,a ceramic vase",
    }[axis] || ""
  );
}
export function comparison(state) {
  const l = state.lab || {},
    axis = l.axis || preferredAxis(state),
    key = axes[axis];
  const row = state.plan[0] || { number: 1, attributes: {} };
  const attributes = { ...row.attributes };
  if (key) delete attributes[key];
  const base = l.base ?? buildPrompt({ ...row, attributes }, state).prompt;
  const seeds = l.noSeed
    ? ["指定不可"]
    : (l.seeds || state.seed)
        .split(/[,\n]/)
        .map((x) => x.trim())
        .filter(Boolean);
  const index = choiceIndex(state.categories);
  const baseline = index[row.attributes[key]]?.promptText;
  let values;
  if (axis === "強度")
    values = (l.strengths ?? "0,0.3,0.5,0.7,0.8,1.0")
      .split(",")
      .map((x) => x.trim());
  else if (axis === "トリガーワード")
    values = [
      "",
      state.record?.trigger || "",
      ...(l.extraTriggers || "")
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean),
    ];
  else if (axis === "基本再現性") values = ["基準"];
  else if (axis === "モデル")
    values = (l.models || "")
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);
  else
    values = [
      baseline,
      ...(l.variants ?? typicalValues(axis)).split(",").map((x) => x.trim()),
    ].filter(Boolean);
  values = [...new Set(values)];
  if (
    !seeds.length ||
    !values.length ||
    (axis !== "基本再現性" && values.length < 2)
  )
    throw new Error("比較する値を2種類以上、シードを1件以上入力してください。");
  if (axis === "強度" && values.some((v) => !v || !Number.isFinite(Number(v))))
    throw new Error("強度には数値を入力してください。");
  return seeds.flatMap((seed) =>
    values.map((value) => ({
      axis,
      value,
      seed,
      model: axis === "モデル" ? value : l.model || state.creator || "",
      resolution: l.resolution || "",
      settings: l.settings || "",
      strength: axis === "強度" ? value : state.record?.strength || "",
      trigger: axis === "トリガーワード" ? value : state.record?.trigger || "",
      negative: buildPrompt(row, state).negative,
      prompt: [
        base,
        key ? value : "",
        axis === "トリガーワード" ? value : state.record?.trigger,
      ]
        .filter(Boolean)
        .join(", "),
      ratings: {},
      outcome: "未検証",
      memo: "",
    })),
  );
}
export function publication(state) {
  const r = state.record || {},
    runs = state.lab?.runs || [];
  const tested = runs.filter((x) => x.outcome !== "未検証");
  const remaining = variables.filter(
    (axis) => !tested.some((x) => x.axis === axis),
  );
  const pending = runs.filter(
    (x) => x.outcome === "未検証" && tested.some((t) => t.axis === x.axis),
  );
  const lines = tested.map(
    (x) => x.axis + " " + x.value + " (" + x.outcome + ")",
  );
  const english = Object.fromEntries(
    variables.map((v, i) => [
      v,
      [
        "Baseline",
        "Strength",
        "Trigger",
        "Hair color",
        "Hairstyle",
        "Gender presentation",
        "Age",
        "Outfit",
        "Background",
        "Composition",
        "Subject",
        "Model",
      ][i],
    ]),
  );
  const result = {
    成功: "success",
    部分成功: "partial success",
    失敗: "failure",
  };
  return {
    日本語: [
      state.projectName,
      state.objective.primary +
        "用。学習先：" +
        (state.destinationCustom || state.destination || "未記録"),
      "トリガー：" +
        (r.trigger || "未記録") +
        " ／ 推奨強度：" +
        (r.strength || "未記録"),
      "得意な表現：" + (r.features || "未記録"),
      "注意：" + (r.cautions || "未記録"),
      "検証結果：" + (lines.join("、") || "未検証"),
      "未検証：" +
        [
          ...remaining,
          ...pending.map(
            (x) => x.axis + " " + (x.value || "なし") + " / " + x.seed,
          ),
        ].join("、"),
    ].join("\n"),
    English: [
      state.projectName,
      "Training base: " +
        (state.destinationCustom || state.destination || "unrecorded"),
      "Trigger: " +
        (r.trigger || "unrecorded") +
        " / Recommended strength: " +
        (r.strength || "unrecorded"),
      "Strengths: " + (r.features || "unrecorded"),
      "Usage notes: " + (r.cautions || "unrecorded"),
      "Test results: " +
        (tested
          .map(
            (x) =>
              english[x.axis] + " " + x.value + " (" + result[x.outcome] + ")",
          )
          .join(", ") || "untested"),
      "Untested: " +
        [
          ...remaining.map((x) => english[x]),
          ...pending.map(
            (x) => english[x.axis] + " " + (x.value || "none") + " / " + x.seed,
          ),
        ].join(", "),
    ].join("\n"),
    SNS: [
      state.projectName,
      state.objective.primary,
      r.trigger && "Trigger " + r.trigger,
      r.strength && "強度 " + r.strength,
      r.url,
    ]
      .filter(Boolean)
      .join(" ｜ "),
  };
}

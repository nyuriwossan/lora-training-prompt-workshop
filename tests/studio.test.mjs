import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { newStudio, applyProfile, setRole } from "../src/studio.mjs";
import {
  generatePlan,
  choiceIndex,
  aggregate,
  generateShortfallRows,
  calculateShortages,
  replaceRowPreservingDistribution,
  buildPrompt,
  parseState,
  serializeState,
} from "../src/core.mjs";
import { compatible } from "../src/constraints.mjs";
import { comparison, publication } from "../src/lab.mjs";
import { restore, persist, listProjects } from "../src/library.mjs";
import { pairedBias } from "../src/review.mjs";
import { createInitialState } from "../src/presets.mjs";
import catalog from "../src/catalog.json" with { type: "json" };
function role(s, id, mode, key) {
  s.categories = s.categories.map((c) =>
    c.id === id ? setRole(c, mode, key) : c,
  );
}
function run(s, n, seed) {
  return generatePlan({
    categories: s.categories,
    total: n,
    seed,
    constraints: s.constraints,
  });
}
const examples = [
  [
    "Tsubaki.3・成人男性黒髪長髪",
    12,
    (s) => {
      s = applyProfile(s, "美青年画風特化");
      role(s, "hairColor", "fixed", "black");
      role(s, "hairLength", "fixed", "long");
      s.categories
        .find((c) => c.id === "bangs")
        .choices.forEach(
          (x) =>
            (x.enabled = [
              "wispy",
              "curtain",
              "side_swept",
              "straight",
            ].includes(x.key)),
        );
      return s;
    },
  ],
  [
    "現代・西洋ファンタジー・和風",
    15,
    (s) => {
      role(s, "world", "distributed");
      role(s, "action", "distributed");
      return s;
    },
  ],
  ["汎用画風", 20, (s) => s],
  ["キャラクター外見固定", 10, (s) => applyProfile(s, "キャラクター特化")],
  [
    "ベリーショート固定",
    12,
    (s) => {
      role(s, "hairLength", "fixed", "very_short");
      role(s, "arrangement", "distributed");
      return s;
    },
  ],
];
test("六工房のマニフェスト件数・ID・プロンプトの一意性", () => {
  const manifest = JSON.parse(
    fs.readFileSync(new URL("../docs/data-manifest.json", import.meta.url)),
  );
  assert.equal(new Set(manifest.map((x) => x.repository)).size, 6);
  for (const row of manifest) assert.match(row.sha, /^[0-9a-f]{40}$/);
  for (const [id, field] of Object.entries(catalog)) {
    assert.equal(
      manifest.reduce((n, r) => n + (r.counts[id] || 0), 0),
      field.choices.length,
    );
    assert.equal(
      new Set(field.choices.map((x) => x.key)).size,
      field.choices.length,
    );
    assert.equal(
      new Set(field.choices.map((x) => x.promptText)).size,
      field.choices.length,
    );
  }
});
for (const [name, n, setup] of examples)
  test(name + " ・100シード", () => {
    const s = setup(newStudio()),
      index = choiceIndex(s.categories);
    let maxRepeat = 0,
      uniquePairs = 0;
    for (let seed = 0; seed < 100; seed++) {
      const { rows } = run(s, n, String(seed));
      assert.equal(rows.length, n);
      const counts = aggregate(rows, s.categories);
      for (const row of rows) {
        assert.ok(
          compatible(row.attributes, index, s.constraints.forbiddenPairs),
        );
        for (const c of s.categories.filter((c) => c.mode === "fixed"))
          assert.equal(row.attributes[c.id], c.fixedChoiceId);
        if (name.startsWith("ベリー")) {
          assert.equal(row.attributes.arrangement, "arrangement/loose");
          assert.ok(
            ["crop", "pixie", "mushroom", "layered_short", "undercut"].includes(
              index[row.attributes.baseCut].key,
            ),
          );
        }
        if (name.startsWith("現代"))
          for (const id of ["outfit", "background", "action"]) {
            const w = index[row.attributes[id]].worlds;
            assert.ok(!w.length || w.includes(index[row.attributes.world].key));
          }
      }
      if (name.startsWith("Tsubaki"))
        assert.deepEqual(
          Object.values(counts.bangs).filter(Boolean),
          [3, 3, 3, 3],
        );
      if (name.startsWith("現代"))
        assert.deepEqual(
          Object.values(counts.world).filter(Boolean),
          [5, 5, 5],
        );
      if (name === "汎用画風")
        for (const id of ["genderPresentation", "ageImpression", "distance"])
          assert.ok(Object.values(counts[id]).filter(Boolean).length >= 3);
      const pairs = rows.map(
        (r) => r.attributes.distance + "|" + r.attributes.expression,
      );
      maxRepeat = Math.max(
        maxRepeat,
        ...pairs.map((k) => pairs.filter((x) => x === k).length),
      );
      uniquePairs += new Set(pairs).size;
    }
    assert.deepEqual(run(s, n, "repeat"), run(s, n, "repeat"));
    console.log(
      name +
        " " +
        100 * n +
        "枚、距離×表情の平均種類数 " +
        uniquePairs / 100 +
        "、最大同一ペア " +
        maxRepeat,
    );
  });
test("禁止ペア・成立不能なロック条件・候補なし", () => {
  const s = newStudio();
  role(s, "hairLength", "fixed", "very_short");
  role(s, "arrangement", "fixed", "low_ponytail");
  assert.throws(() => run(s, 12, "bad"), /固定/);
  role(s, "arrangement", "disabled");
  s.constraints.forbiddenPairs = [
    { a: "hairLength/very_short", b: "subject/person" },
  ];
  assert.throws(() => run(s, 12, "bad"), /禁止/);
  s.constraints.forbiddenPairs = [];
  s.categories
    .find((c) => c.id === "bangs")
    .choices.forEach((x) => (x.enabled = false));
  assert.throws(() => run(s, 12, "bad"), /候補/);
});
test("採用の実測のみ集計して不足を補完し、追加を元の目標に加算しない", () => {
  const s = newStudio();
  s.categories = s.categories.filter((c) => c.id === "bangs");
  const rows = run(s, 12, "actual").rows;
  s.plan = rows.map((r) => ({
    ...r,
    status: "adopted",
    actual: { bangs: "bangs/curtain" },
  }));
  const extra = generateShortfallRows(s);
  assert.ok(
    extra.length && extra.every((r) => r.attributes.bangs !== "bangs/curtain"),
  );
  const missing = s.plan.map((r) => ({ ...r, actual: {} }));
  assert.equal(
    Object.values(aggregate(missing, s.categories, "adopted").bangs).reduce(
      (a, b) => a + b,
    ),
    0,
  );
  s.plan.push(
    ...extra.map((r) => ({
      ...r,
      status: "adopted",
      actual: { ...r.attributes },
    })),
  );
  assert.equal(generateShortfallRows(s).length, 0);
});
test("部分再抽選はロック・他属性・配分を保つ", () => {
  const s = newStudio(),
    rows = run(s, 12, "lock").rows;
  rows[0].locks = ["bangs"];
  rows[1].locked = true;
  const { rows: after } = replaceRowPreservingDistribution(
    rows,
    rows[0].id,
    s.categories,
    "seed",
    s.constraints,
    ["bangs", "expression"],
  );
  assert.notEqual(
    rows[0].attributes.expression,
    after[0].attributes.expression,
  );
  assert.deepEqual(rows[1], after[1]);
  assert.deepEqual(
    aggregate(rows, s.categories),
    aggregate(after, s.categories),
  );
  rows.forEach((r, i) => {
    for (const key of Object.keys(r.attributes).filter(
      (x) => x !== "expression",
    ))
      assert.equal(r.attributes[key], after[i].attributes[key]);
  });
});
test("強度以外を固定・複数シード・未検証と失敗の公開文", () => {
  const s = newStudio();
  s.plan = run(s, 12, "lab").rows;
  s.rawBase = " (custom::1.01) 日本語  ";
  s.rawNegative = " そのまま ";
  assert.ok(buildPrompt(s.plan[0], s).prompt.startsWith(s.rawBase));
  assert.equal(buildPrompt(s.plan[0], s).negative, s.rawNegative);
  s.lab = { seeds: "123,456" };
  const rows = comparison(s);
  assert.equal(rows.length, 12);
  for (const batch of [rows.slice(0, 6), rows.slice(6)])
    assert.equal(
      new Set(
        batch.map(({ strength, value, ...common }) => JSON.stringify(common)),
      ).size,
      1,
    );
  s.lab.runs = rows;
  assert.match(publication(s).English, /Test results: untested/);
  rows[1].outcome = "失敗";
  assert.match(publication(s).English, /failure/);
  s.lab = { axis: "髪色", variants: "black hair,silver hair", noSeed: true };
  const variants = comparison(s);
  assert.equal(variants.length, 2);
  assert.equal(variants[0].seed, "指定不可");
});
test("ライブラリ・旧保存を別キーに移行・破損時に原本を保持", () => {
  const store = Object.assign(
    Object.create({
      getItem(k) {
        return this[k] ?? null;
      },
      setItem(k, v) {
        this[k] = v;
      },
    }),
    {},
  );
  const legacy = createInitialState();
  legacy.schemaVersion = "0.2.0";
  legacy.plan = run(legacy, 12, "old").rows;
  legacy.plan[0].status = "adopted";
  delete legacy.plan[0].actual;
  const original = JSON.stringify(legacy);
  store.setItem("lora-workshop-project", original);
  const loaded = restore(store);
  persist(store, loaded.id, loaded.state);
  assert.equal(store.getItem("lora-workshop-project"), original);
  assert.equal(loaded.state.plan[0].status, "adopted");
  assert.equal(loaded.state.plan[0].actual?.hairColor, undefined);
  persist(store, "copy", { ...loaded.state, projectName: "複製" });
  assert.equal(listProjects(store).length, 2);
  assert.equal(restore(store).state.projectName, "複製");
  assert.deepEqual(restore(store, loaded.id).state.plan, loaded.state.plan);
  assert.deepEqual(
    parseState(serializeState(newStudio())).objective,
    newStudio().objective,
  );
  store.setItem("lora-workshop-v1/project/copy", "{");
  assert.throws(() => restore(store), /JSON/);
  assert.equal(store.getItem("lora-workshop-v1/project/copy"), "{");
});
test("採用画像の相関連動の指摘には未確認を使わない", () => {
  const s = newStudio();
  const rows = ["long", "long", "short", "short"].map((h) => ({
    status: "adopted",
    attributes: {},
    actual: {
      hairLength: "hairLength/" + h,
      outfit: "outfit/" + (h === "long" ? "kimono" : "ball_gown"),
    },
  }));
  assert.equal(pairedBias(rows, s.categories, true).length, 2);
  assert.deepEqual(pairedBias(rows, s.categories), []);
});
test("人物・静物・風景を混在させ、人物属性を適用する行を限定", () => {
  const s = applyProfile(newStudio(), "筆致・画材特化");
  const { rows } = run(s, 12, "mixed");
  for (const key of ["person", "object", "landscape"])
    assert.equal(
      rows.filter((r) => r.attributes.subject === "subject/" + key).length,
      4,
    );
  for (const r of rows.filter((r) => r.attributes.subject !== "subject/person"))
    assert.ok(!r.attributes.outfit && !r.attributes.bangs);
});
test("出力形式を変えても自由入力を保持し、除外語は自然文に再挿入しない", () => {
  const s = newStudio();
  s.rawBase = "  自由記述::1.25  ";
  s.rawNegative = "改行\n  維持";
  const row = run(s, 12, "formats").rows[0];
  const item = choiceIndex(s.categories)[row.attributes.bangs];
  s.phrasePolicy.forbiddenPositive = item.promptText;
  for (const format of [
    "英語自然文",
    "英語Markdown",
    "汎用英語タグ",
    "PixAI SDXL系",
    "PixAI Tsubaki系",
    "NovelAI向け",
    "日本語設定一覧",
  ]) {
    const built = buildPrompt(row, { ...s, format });
    assert.ok(built.prompt.startsWith(s.rawBase));
    assert.ok(!built.prompt.includes(item.promptText));
    assert.equal(built.negative, s.rawNegative);
  }
  assert.equal(
    buildPrompt(row, {
      ...s,
      environment: { ...s.environment, negativeMode: "unknown" },
    }).negative,
    "",
  );
});
test("不正な入れ子のJSONと将来のスキーマを拒否", () => {
  const s = newStudio();
  assert.throws(
    () => parseState(JSON.stringify({ ...s, contract: { required: {} } })),
    /JSON/,
  );
  assert.throws(
    () => parseState(JSON.stringify({ ...s, schemaVersion: "9.0.0" })),
    /新しい/,
  );
});

test("未選択の色が実画像に現れた場合も採用分布と超過に表示", () => {
  const s = newStudio();
  role(s, "hairColor", "fixed", "black");
  s.plan = run(s, 12, "white").rows;
  s.plan[0] = {
    ...s.plan[0],
    status: "adopted",
    actual: { hairColor: "hairColor/white" },
  };
  const white = calculateShortages(s.plan, s.categories).find(
    (x) => x.choiceId === "hairColor/white",
  );
  assert.equal(white.planned, 0);
  assert.equal(white.adopted, 1);
});

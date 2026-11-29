import test from "node:test";
import assert from "node:assert/strict";
import { buildPrompt, choiceIndex } from "../src/core.mjs";
import { compatible } from "../src/constraints.mjs";
import {
  defaultScatterSettings,
  generateScatter,
  scatterDesign,
  scatterList,
  scatterProject,
  scatterText,
} from "../src/scatter.mjs";
import { emptyScatter, readScatter } from "../src/scatter-storage.mjs";
const settings = (patch) => ({ ...defaultScatterSettings(), ...patch });
const draw = (patch, seed = "test") => generateScatter(settings(patch), seed);
const values = (rows, id) => rows.map((row) => row.attributes[id]);
const unique = (rows, id) => new Set(values(rows, id));

test("髪型のみ。共通の長髪を固定し、前髪・後ろ髪を独立に配分", () => {
  const s = settings({}),
    batch = draw({});
  assert.deepEqual(batch, generateScatter(s, "test"));
  for (const row of batch.rows) {
    assert.deepEqual(Object.keys(row.attributes).sort(), [
      "bangs",
      "baseCut",
      "hairLength",
    ]);
    assert.equal(row.attributes.hairLength, "hairLength/long");
    assert.ok(row.delta.includes("waist-length hair"));
  }
  assert.ok(unique(batch.rows, "baseCut").size >= 4);
  assert.ok(unique(batch.rows, "bangs").size >= 6);
  assert.notDeepEqual(draw({}, "another").rows, batch.rows);
});
test("髪型＋表情だけを出力。喜怒哀楽の4グループを12枚に3件ずつ", () => {
  const b = draw({
    sections: ["hair", "expression"],
    emotion: "balanced",
    emitLength: false,
  });
  const groups = [
    ["smile", "beam"],
    ["glare", "shout", "anger"],
    ["lower", "teary", "cry"],
    ["pleasantSurprise", "knowing", "bashfulSmile"],
  ];
  assert.deepEqual(
    groups.map(
      (g) =>
        b.rows.filter((r) => g.includes(r.attributes.expression.split("/")[1]))
          .length,
    ),
    [3, 3, 3, 3],
  );
  for (const row of b.rows) {
    assert.ok(row.attributes.bangs);
    assert.doesNotMatch(row.delta, /waist-length hair/);
    assert.equal(row.attributes.outfit, undefined);
  }
});
test("枚数プリセットと複数シードで範囲・連続・配分を検査", () => {
  for (const count of [6, 8, 10, 12, 15, 20])
    for (let seed = 0; seed < 10; seed++) {
      const s = settings({
        sections: ["hair", "outfit", "distance"],
        outfits: ["japanese", "chinese"],
        frames: ["face_close_up", "upper_body", "waist_up", "full_body"],
        count,
      });
      const b = generateScatter(s, String(seed));
      assert.equal(b.rows.length, count);
      const index = choiceIndex(scatterDesign(s, String(seed)).categories);
      for (const r of b.rows) {
        assert.ok(compatible(r.attributes, index));
        assert.ok(
          index[r.attributes.outfit].groups.some((g) =>
            ["chinese", "wafuku"].includes(g),
          ),
        );
        assert.equal(r.attributes.background, undefined);
      }
      for (const id of ["bangs", "distance", "outfit"]) {
        const ids = values(b.rows, id);
        assert.ok(ids.every((v, i) => i === 0 || ids[i - 1] !== v));
      }
      const counts = s.frames.map(
        (f) =>
          values(b.rows, "distance").filter((x) => x === "distance/" + f)
            .length,
      );
      assert.ok(Math.max(...counts) - Math.min(...counts) <= 1);
    }
});
test("背景なし／無地中心／自然を区別。髪色も明示した場合だけ出力", () => {
  const none = draw({
    sections: ["expression"],
    backgrounds: ["simple", "nature"],
  });
  assert.ok(
    none.rows.every((r) => Object.keys(r.attributes).join() === "expression"),
  );
  const b = draw({
    sections: ["background"],
    backgrounds: ["simple", "nature"],
    count: 12,
  });
  assert.ok(b.rows.filter((r) => r.delta.startsWith("plain ")).length >= 6);
  const hair = draw({
    hair: ["arrangement", "hairColor", "hairTexture"],
    lengths: ["short", "long"],
  });
  assert.ok(unique(hair.rows, "hairColor").size > 1);
  for (const r of hair.rows) {
    if (r.attributes.hairLength === "hairLength/short")
      assert.equal(r.attributes.arrangement, "arrangement/loose");
  }
});
test("現代服の単独指定では世界観タグだけが一致する和服・制服・水着などを含めない", () => {
  const design = scatterDesign(
    settings({ sections: ["outfit"], outfits: ["modern"] }),
    "everyday",
  );
  const choices = design.categories[0].choices;
  assert.ok(choices.some((x) => x.key === "simple_tshirt_and_jeans"));
  for (const x of choices) {
    assert.ok(
      !x.groups.some((g) =>
        ["wafuku", "uniform", "lingerie", "swimwear", "chinese"].includes(g),
      ),
    );
  }
});
test("構図とポーズに適合条件を適用し、不可能な設定には理由を返す", () => {
  const s = settings({
    sections: ["distance", "pose"],
    frames: ["face_close_up", "full_body"],
    poses: ["turn"],
  });
  assert.ok(
    generateScatter(s, "turn").rows.every(
      (r) => r.attributes.distance === "distance/full_body",
    ),
  );
  assert.throws(
    () => generateScatter({ ...s, frames: ["face_close_up"] }, "bad"),
    /構図/,
  );
  assert.throws(() => draw({ sections: [] }), /項目/);
  assert.throws(() => draw({ lengths: [] }), /範囲/);
  assert.throws(() => draw({ count: 0 }), /枚数/);
});
test("差分・共通＋差分・Markdown一覧。カード番号は本文に出さない", () => {
  const s = settings({
    useBase: true,
    base: "  (筆致:1.2), best quality\n手入力  ",
  });
  const b = generateScatter(s, "out");
  for (const row of b.rows) {
    assert.equal(scatterText(row.delta, s), row.delta);
    assert.ok(!row.delta.includes("手入力"));
    assert.doesNotMatch(row.delta, /No\.|^1\. |prompt_/);
    assert.equal(
      scatterText(row.delta, { ...s, combined: true }),
      s.base + "\n" + row.delta,
    );
    assert.equal(
      scatterText(row.delta, { ...s, useBase: false, combined: true }),
      row.delta,
    );
  }
  assert.equal(scatterList(b.rows, s), b.rows.map((r) => r.delta).join("\n\n"));
  assert.match(scatterList(b.rows, s, true), /^1\. /);
  assert.match(scatterList(b.rows, s, true), /\n12\. /);
});
test("最後の設定・プリセット・生成済み本文を復元し、前回の範囲で詳細設計へ渡す", () => {
  const s = settings({
    sections: ["hair", "background", "pose"],
    backgrounds: ["simple"],
    count: 8,
    emitLength: false,
  });
  const result = generateScatter(s, "save");
  const draft = {
    ...s,
    sections: ["expression"],
    useBase: true,
    base: "原文",
    combined: true,
  };
  const store = {
    ...emptyScatter(),
    settings: draft,
    result,
    presets: [{ name: "無地", settings: s }],
  };
  const loaded = readScatter(JSON.stringify(store));
  assert.deepEqual(loaded, store);
  assert.throws(() => readScatter('{"version":2}'));
  const project = scatterProject(loaded.result, draft);
  assert.equal(project.plan.length, 8);
  for (const category of project.categories.filter((c) => c.enabled)) {
    const total = category.choices
      .filter((choice) => choice.enabled)
      .reduce((sum, choice) => sum + choice.targetPercent, 0);
    assert.ok(Math.abs(total - 100) < 1e-8);
  }
  project.plan.forEach((row, i) =>
    assert.equal(
      buildPrompt(row, project).prompt,
      scatterText(result.rows[i].delta, draft),
    ),
  );
});

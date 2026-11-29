"use client";
import { useState } from "react";
import {
  applyProfile,
  applyHair,
  purposes,
  profiles,
  purposeProfiles,
  hairSets,
  generators,
  destinations,
  formats,
  hairFields,
  setRole,
} from "../src/studio.mjs";
import { allocateCounts } from "../src/core.mjs";
import {
  variables,
  comparison,
  metrics,
  publication,
  preferredAxis,
  typicalValues,
} from "../src/lab.mjs";
import { principles, practicalNotes } from "../src/guide.mjs";
const official = "https://blog.pixai.art/en/dit-lora-training-guide/";
export const rooms = [
  "ホーム",
  "初心者モード",
  "詳細設計モード",
  "LoRA検証室",
  "制作記録",
  "LoRA学習ガイド",
];
const roomText = [
  "",
  "質問に答えて、最初の学習画像セットを組み立てる。",
  "固定する特徴や候補の比率、禁止する組み合わせを指定する。",
  "一つずつ条件を変えて、学習後の表現を見比べる。",
  "画像セットと学習条件を保存し、公開文をまとめる。",
  "LoRAのしくみと制作者の実践例を読む。",
];
const roomIcon = ["", "✎", "☷", "◐", "▤", "❖"];
export function Landing({ open }: any) {
  return (
    <section className="studio-home">
      <div className="atelier-hero">
        <div>
          <p className="kicker">LoRA Training Prompt Workshop</p>
          <h2>
            学習画像の
            <br />
            設計工房
          </h2>
          <p>
            何を覚えさせるか。何を変えるか。
            <br />
            学習画像の設計から、選定・検証・制作記録まで。
          </p>
          <button className="button primary" onClick={() => open(1)}>
            初心者モードで始める　→
          </button>
          <a className="button subtle scatter-entry" href="./scatter/">散らしプロンプトメーカー　→</a>
        </div>
        <img
          src="./sketchbook.webp"
          alt="同じ画風で前髪と向きを描き分けた人物のスケッチ"
        />
      </div>
      <div className="room-grid">
        {rooms.slice(2).map((r, i) => (
          <button key={r} onClick={() => open(i + 2)}>
            <span aria-hidden="true">{roomIcon[i + 2]}</span>
            <strong>{r}</strong>
            <small>{roomText[i + 2]}</small>
          </button>
        ))}
      </div>
    </section>
  );
}
export function Select({ label, options, value, onChange }: any) {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value ?? ""} onChange={(e) => onChange(e.target.value)}>
        {options.map((x: string) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    </label>
  );
}
function Text({ label, value, onChange, multi = false, type = "text" }: any) {
  return (
    <label className="field">
      <span>{label}</span>
      {multi ? (
        <textarea
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          type={type}
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </label>
  );
}
export function Variation({ state, patch }: any) {
  const [group, setGroup] = useState("髪型"),
    [search, setSearch] = useState("");
  const groups: Record<string, string[]> = {
    髪型: hairFields,
    人物: [
      "subject",
      "genderPresentation",
      "ageImpression",
      "faceShape",
      "eyeShape",
      "skinTone",
    ],
    "衣装・背景": [
      "outfit",
      "garmentColor",
      "silhouette",
      "eras",
      "architecture",
      "fabric",
      "ornament",
      "background",
      "world",
      "environmentTypes",
      "times",
      "seasons",
      "weather",
      "primaryLights",
      "densities",
    ],
    "構図・表情": [
      "bodyDirection",
      "distance",
      "angle",
      "gaze",
      "posture",
      "action",
      "placement",
      "expression",
    ],
  };
  const update = (c: any) =>
    patch({
      categories: state.categories.map((x: any) => (x.id === c.id ? c : x)),
    });
  function worldMode(mode: string) {
    patch({
      worldMode: mode,
      constraints: { ...state.constraints, worldMode: mode },
      categories: state.categories.map((c: any) =>
        c.id === "world"
          ? setRole(
              c,
              mode === "世界観統一"
                ? "fixed"
                : mode === "世界観分散"
                  ? "distributed"
                  : "disabled",
            )
          : c,
      ),
    });
  }
  return (
    <>
      <div className="form-grid">
        <Select
          label="髪型の分散"
          value={state.hairPreset || "自由設定"}
          options={hairSets}
          onChange={(v: string) => patch(applyHair(state, v))}
        />
        <Select
          label="世界観の連動"
          value={state.worldMode || "個別指定"}
          options={["個別指定", "世界観統一", "世界観分散", "世界観ミックス"]}
          onChange={worldMode}
        />
      </div>
      <div className="studio-chips">
        {Object.keys(groups).map((g) => (
          <button
            aria-pressed={group === g}
            key={g}
            onClick={() => {
              setGroup(g);
              setSearch("");
            }}
          >
            {g}
          </button>
        ))}
      </div>
      {state.categories
        .filter((c: any) => groups[group].includes(c.id))
        .map((c: any) => (
          <details className="studio-fold" key={c.id}>
            <summary>
              {c.label}
              <small>
                {c.mode === "fixed"
                  ? c.choices.find((x: any) => x.id === c.fixedChoiceId)
                      ?.labelJa
                  : c.mode === "distributed"
                    ? "分散 · " +
                      c.choices.filter((x: any) => x.enabled).length +
                      "候補"
                    : "AIに任せる"}
              </small>
            </summary>
            <div>
              <Select
                label="指定方法"
                value={
                  (
                    {
                      fixed: "固定する",
                      distributed: "選択範囲内で分散する",
                      disabled: "AIに任せる",
                    } as any
                  )[c.mode]
                }
                options={["固定する", "選択範囲内で分散する", "AIに任せる"]}
                onChange={(v: string) =>
                  update(
                    setRole(
                      c,
                      v === "固定する"
                        ? "fixed"
                        : v === "AIに任せる"
                          ? "disabled"
                          : "distributed",
                    ),
                  )
                }
              />
              {c.mode !== "disabled" && (
                <>
                  <Text
                    label="候補を検索"
                    value={search}
                    onChange={setSearch}
                  />
                  {c.id === "hairLength" && c.mode === "distributed" && (
                    <div className="studio-chips">
                      {["短髪", "中髪", "長髪"].map((name, i) => (
                        <button
                          key={name}
                          onClick={() =>
                            update({
                              ...c,
                              choices: c.choices.map((x: any, j: number) => ({
                                ...x,
                                enabled:
                                  i === 0
                                    ? j < 3
                                    : i === 1
                                      ? j >= 3 && j < 5
                                      : j >= 5,
                              })),
                            })
                          }
                        >
                          {name}
                        </button>
                      ))}
                    </div>
                  )}
                  {["outfit", "background", "action"].includes(c.id) &&
                    c.mode === "distributed" && (
                      <GenreSelect category={c} update={update} />
                    )}
                  <div className="studio-chips">
                    {c.choices
                      .filter((x: any) =>
                        (x.labelJa + x.promptText)
                          .toLowerCase()
                          .includes(search.toLowerCase()),
                      )
                      .map((x: any) => (
                        <button
                          aria-pressed={
                            c.mode === "fixed"
                              ? x.id === c.fixedChoiceId
                              : x.enabled
                          }
                          key={x.id}
                          onClick={() =>
                            update({
                              ...c,
                              fixedChoiceId:
                                c.mode === "fixed" ? x.id : c.fixedChoiceId,
                              choices: c.choices.map((y: any) =>
                                x.id === y.id
                                  ? {
                                      ...y,
                                      enabled: c.mode === "fixed" || !y.enabled,
                                    }
                                  : y,
                              ),
                            })
                          }
                        >
                          {x.labelJa}
                        </button>
                      ))}
                  </div>
                </>
              )}
            </div>
          </details>
        ))}
    </>
  );
}
const genreNames: Record<string, string> = {
  modern: "現代",
  japanese: "和風",
  western_fantasy: "西洋ファンタジー",
  sci_fi: "SF",
  historical_western: "西洋宮廷",
  desert: "砂漠",
  casual: "カジュアル",
  sporty: "スポーツ",
  traditional: "伝統衣装",
  costume: "コスプレ",
  dark_fantasy: "ゴシック・ダーク",
  daily: "日常",
  street: "ストリート",
  formal: "フォーマル",
  uniform: "制服",
  wafuku: "和服",
  chinese: "中華風",
  simple: "シンプル",
  school: "学園",
  court: "宮廷",
  indoor: "室内",
  outdoor: "屋外",
  standing: "立ち姿",
  sitting: "座り姿",
  preset: "衣装プリセット",
};
function GenreSelect({ category, update }: any) {
  const tags = (x: any) => [...(x.worlds || []), ...(x.groups || [])];
  const options = Object.keys(genreNames).filter((g) =>
    category.choices.some((x: any) => tags(x).includes(g)),
  );
  const selected: string[] = category.genres || [];
  return (
    <details>
      <summary>ジャンルで候補をまとめて選ぶ</summary>
      <div className="studio-chips">
        {options.map((g) => (
          <button
            key={g}
            aria-pressed={selected.includes(g)}
            onClick={() => {
              const genres = selected.includes(g)
                ? selected.filter((k) => k !== g)
                : [...selected, g];
              update({
                ...category,
                genres,
                choices: category.choices.map((x: any) => ({
                  ...x,
                  enabled: genres.some((k) => tags(x).includes(k)),
                })),
              });
            }}
          >
            {genreNames[g]}
          </button>
        ))}
      </div>
    </details>
  );
}
export function EnvironmentFields({ state, patch }: any) {
  return (
    <>
      <Select
        label="学習画像の生成環境"
        options={generators}
        value={state.creator}
        onChange={(v: string) =>
          patch({
            creator: v,
            creatorCustom: "",
            environment: {
              ...state.environment,
              weightMode: "none",
              negativeMode: [generators[0], generators[2]].includes(v)
                ? "available"
                : "unknown",
            },
            format:
              v === generators[1]
                ? formats[4]
                : v === generators[2]
                  ? formats[5]
                  : [generators[3], generators[5]].includes(v)
                    ? formats[1]
                    : v === generators[0]
                      ? formats[3]
                      : formats[0],
          })
        }
      />
      {state.creator === "自由指定" && (
        <Text
          label="画像生成環境名"
          value={state.creatorCustom}
          onChange={(v: string) => patch({ creatorCustom: v })}
        />
      )}
      <Select
        label="LoRAの学習先"
        options={destinations}
        value={state.destination}
        onChange={(v: string) =>
          patch({ destination: v, destinationCustom: "" })
        }
      />
      {state.destination === "自由指定" && (
        <Text
          label="学習先モデル名"
          value={state.destinationCustom}
          onChange={(v: string) => patch({ destinationCustom: v })}
        />
      )}
    </>
  );
}
const exampleBase: Record<string, string> = {
  "画風・絵柄": "soft watercolor shading, fine ink outlines",
  線画: "fine tapered ink outlines",
  "塗り方・筆致": "layered opaque brushstrokes",
  "画材・テクスチャ": "dry pastel on textured paper",
  "色彩・配色": "muted teal and warm ochre palette",
  "光・特殊効果": "soft golden rim light",
  "顔・顔立ち": "oval face, softly arched brows",
  キャラクター: "a character with amber eyes and a small beauty mark",
  "衣装・装飾": "a short jacket with a double row of brass buttons",
  "ポーズ・構図": "three-quarter view with a diagonal composition",
};
export function Wizard({ state, patch, generate, step, setStep }: any) {
  const titles = [
    "何を覚えさせたい？",
    "どの環境で作る？",
    "何枚の画像で学習する？",
    "共通の特徴を書き出す",
    "画像ごとに変える特徴を選ぶ",
    "画像セットの配分を確認",
  ];
  const profile = (v: string, purpose: string) =>
    patch(applyProfile(state, v, purpose));
  const count = (n: number) =>
    patch({ objective: { ...state.objective, count: n } });
  return (
    <section className="studio-pane">
      <p className="kicker">初心者モード　{step} / 6</p>
      <h2>{titles[step - 1]}</h2>
      {step === 1 && (
        <>
          <div className="purpose-grid">
            {purposes.map((p, i) => (
              <button
                aria-pressed={state.objective.primary === p}
                key={p}
                onClick={() => profile(profiles[purposeProfiles[i]], p)}
              >
                {p}
              </button>
            ))}
          </div>
          <Select
            label="目的別の推奨プリセット"
            options={profiles}
            value={state.profile}
            onChange={(v: string) => profile(v, state.objective.primary)}
          />
        </>
      )}
      {step === 2 && <EnvironmentFields state={state} patch={patch} />}
      {step === 3 && (
        <>
          <div className="studio-chips">
            {[
              "少数精鋭　10〜15枚",
              "バランス重視　16〜24枚",
              "バリエーション重視　25〜40枚",
              "自由指定",
            ].map((x, i) => (
              <button
                key={x}
                aria-pressed={state.countPreset === x}
                onClick={() =>
                  patch({
                    countPreset: x,
                    objective: {
                      ...state.objective,
                      count: [12, 20, 32, state.objective.count][i],
                    },
                  })
                }
              >
                {x}
              </button>
            ))}
          </div>
          <Text
            type="number"
            label="設計する枚数（1〜200枚）"
            value={state.objective.count}
            onChange={(v: string) => count(Number(v))}
          />
          {state.destination === destinations[0] && (
            <div className="studio-note">
              <strong>制作者の実践メモ</strong>
              <p>{practicalNotes[0][1]}</p>
              <Official />
            </div>
          )}
        </>
      )}
      {step === 4 && (
        <>
          <Select
            label="生成環境のネガティブ欄"
            options={["使用可能", "使用不可", "未確認"]}
            value={
              state.environment.negativeMode === "available"
                ? "使用可能"
                : state.environment.negativeMode === "unavailable"
                  ? "使用不可"
                  : "未確認"
            }
            onChange={(v: string) =>
              patch({
                environment: {
                  ...state.environment,
                  negativeMode:
                    v === "使用可能"
                      ? "available"
                      : v === "使用不可"
                        ? "unavailable"
                        : "unknown",
                },
              })
            }
          />
          <Text
            multi
            label="共通のベースプロンプト"
            value={state.rawBase}
            onChange={(v: string) => patch({ rawBase: v })}
          />
          {!state.rawBase && (
            <button
              className="button subtle"
              onClick={() =>
                patch({
                  rawBase:
                    exampleBase[state.objective.primary] ||
                    "soft watercolor shading, fine ink outlines",
                })
              }
            >
              目的に合う記入例を使う
            </button>
          )}
          <p>
            画風、筆致、塗り、色彩、外見、使用LoRAや強調構文をそのまま貼り付けられます。
          </p>
          <Text
            multi
            label="ネガティブプロンプト"
            value={state.rawNegative}
            onChange={(v: string) => patch({ rawNegative: v })}
          />
        </>
      )}
      {step === 5 && <Variation state={state} patch={patch} />}
      {step === 6 && (
        <>
          <Select
            label="出力形式"
            options={formats}
            value={state.format}
            onChange={(v: string) => patch({ format: v })}
          />
          <h3>予定配分 · {state.objective.count} 枚</h3>
          {state.categories
            .filter((c: any) => c.mode !== "disabled")
            .map((c: any) => {
              let detail;
              try {
                const opts = c.choices.filter(
                  (x: any) =>
                    x.enabled &&
                    (c.mode !== "fixed" || c.fixedChoiceId === x.id),
                );
                const counts = allocateCounts(
                  opts.map((x: any) => ({
                    ...x,
                    targetPercent:
                      state.constraints.distributionMode === "equal"
                        ? 1
                        : x.targetPercent,
                  })),
                  state.objective.count,
                );
                detail = opts
                  .filter((x: any) => counts[x.id])
                  .map((x: any) => x.labelJa + " " + counts[x.id] + "枚")
                  .join(" ／ ");
              } catch (e: any) {
                detail = e.message;
              }
              return (
                <p className="preview-line" key={c.id}>
                  <b>{c.label}</b> {detail}
                </p>
              );
            })}
          <small>
            髪の長さや禁止条件に応じた調整は、生成後の配分表で確認できます。
          </small>
        </>
      )}
      <div className="action-row">
        {step > 1 && (
          <button className="button subtle" onClick={() => setStep(step - 1)}>
            戻る
          </button>
        )}
        <button
          className="button primary"
          onClick={() => (step === 6 ? generate() : setStep(step + 1))}
        >
          {step === 6 ? "学習画像セットを生成" : "次へ　→"}
        </button>
      </div>
    </section>
  );
}
function Official() {
  return (
    <p>
      <b>公式仕様</b>
      　Tsubaki系DiT学習は10〜100枚を受付。PixAIの推奨は25枚以上です。
      <a href={official}>PixAI公式ガイド（2026-11-29確認）</a>
    </p>
  );
}
export function Guide() {
  return (
    <section className="studio-pane">
      <h2>LoRA学習ガイド</h2>
      <div className="guide-flow">
        {[
          "共通の筆致を決める",
          "前髪・衣装・構図を変える",
          "採用画像を見比べる",
          "学習して強度を検証",
        ].map((x) => (
          <b key={x}>{x}</b>
        ))}
      </div>
      <h3>一般的な学習原理</h3>
      {principles.map(([title, body]) => (
        <details key={title} className="studio-fold">
          <summary>{title}</summary>
          <p>{body}</p>
        </details>
      ))}
      <h3>制作者の実践メモ</h3>
      {practicalNotes.map(([title, body]) => (
        <article key={title}>
          <h4>{title}</h4>
          <p>{body}</p>
        </article>
      ))}
      <Official />
      <p>
        PixAIではモデルとモードでネガティブ欄の対応が変わります。NovelAIの数値強調はV4以降で使えます。確認日
        2026-11-29。
        <a href="https://docs.pixai.art/docs/models/other-models">
          PixAI モデル別対応表
        </a>
        <a href="https://docs.novelai.net/en/image/strengthening-weakening/">
          NovelAI 強調構文
        </a>
      </p>
      <p>
        <b>未検証の仮説</b>
        　前髪4種類を均等にすれば特定の前髪の固定化が弱まるか。学習後に同じ条件で別の前髪を指定して確かめます。
      </p>
    </section>
  );
}
export function Lab({ state, patch, error }: any) {
  const l = state.lab || {},
    set = (d: any) => patch({ lab: { ...l, ...d } }),
    axis = l.axis || preferredAxis(state);
  const [expanded, setExpanded] = useState<number | null>(null);
  function create() {
    try {
      const runs = comparison(state);
      set({ runs: [...(l.runs || []), ...runs] });
    } catch (e: any) {
      error(e.message);
    }
  }
  function result(i: number, d: any) {
    set({
      runs: l.runs.map((r: any, j: number) => (i === j ? { ...r, ...d } : r)),
    });
  }
  return (
    <section className="studio-pane">
      <p className="kicker">{state.objective.primary}</p>
      <h2>LoRA検証室</h2>
      <p>同じベースプロンプト・生成設定で、一つの条件を変えて比較します。</p>
      <Select
        label="比較する条件"
        options={variables}
        value={axis}
        onChange={(v: string) => set({ axis: v, variants: typicalValues(v) })}
      />
      <div className="form-grid">
        <Text
          label="共通モデル"
          value={l.model ?? state.creator}
          onChange={(v: string) => set({ model: v })}
        />
        <Text
          label="解像度"
          value={l.resolution}
          onChange={(v: string) => set({ resolution: v })}
        />
        <Text
          label="その他の生成設定"
          value={l.settings}
          onChange={(v: string) => set({ settings: v })}
        />
        <Text
          label="シード（複数はカンマ区切り）"
          value={l.seeds ?? state.seed}
          onChange={(v: string) => set({ seeds: v })}
        />
      </div>
      <label className="inline-check">
        <input
          type="checkbox"
          checked={!!l.noSeed}
          onChange={(e) => set({ noSeed: e.target.checked })}
        />
        生成環境でシードを指定できない
      </label>
      <details className="studio-fold">
        <summary>共通ベースプロンプトを指定</summary>
        <Text
          multi
          label="空欄に戻すと1枚目の計画を使用。比較対象の属性は本文から外してください。"
          value={l.base}
          onChange={(v: string) => set({ base: v || undefined })}
        />
      </details>
      {axis === "強度" ? (
        <Text
          label="比較する強度（0はLoRAなし）"
          value={l.strengths ?? "0,0.3,0.5,0.7,0.8,1.0"}
          onChange={(v: string) => set({ strengths: v })}
        />
      ) : axis === "トリガーワード" ? (
        <>
          <Text
            label="トリガーワード"
            value={state.record?.trigger}
            onChange={(v: string) =>
              patch({ record: { ...state.record, trigger: v } })
            }
          />
          <Text
            label="追加の比較語"
            value={l.extraTriggers}
            onChange={(v: string) => set({ extraTriggers: v })}
          />
        </>
      ) : axis === "モデル" ? (
        <Text
          label="互換性を確認したモデル名（カンマ区切り）"
          value={l.models}
          onChange={(v: string) => set({ models: v })}
        />
      ) : (
        axis !== "基本再現性" && (
          <Text
            label={axis + "の比較値（英語、カンマ区切り）"}
            value={l.variants ?? typicalValues(axis)}
            onChange={(v: string) => set({ variants: v })}
          />
        )
      )}
      <button className="button primary" onClick={create}>
        比較セットを追加
      </button>
      {(l.runs || []).map((r: any, i: number) => (
        <article className="studio-fold" key={i}>
          <button
            className="run-title"
            aria-expanded={expanded === i}
            onClick={() => setExpanded(expanded === i ? null : i)}
          >
            {r.axis} · {r.value || "なし"}　{r.outcome}　⌄
          </button>
          {expanded === i && (
            <div>
              <p>
                モデル {r.model} ／ シード {r.seed} ／ 解像度{" "}
                {r.resolution || "未記録"} ／ 強度 {r.strength || "未記録"} ／{" "}
                {r.settings}
              </p>
              <pre>{r.prompt}</pre>
              {r.negative && <pre>{r.negative}</pre>}
              <Select
                label="検証結果"
                options={["未検証", "成功", "部分成功", "失敗"]}
                value={r.outcome}
                onChange={(v: string) => result(i, { outcome: v })}
              />
              <div className="form-grid">
                {metrics.map((m) => (
                  <Select
                    key={m}
                    label={m}
                    options={["未検証", "1", "2", "3", "4", "5"]}
                    value={r.ratings[m] || "未検証"}
                    onChange={(v: string) =>
                      result(i, { ratings: { ...r.ratings, [m]: v } })
                    }
                  />
                ))}
              </div>
              <Text
                multi
                label="検証メモ"
                value={r.memo}
                onChange={(v: string) => result(i, { memo: v })}
              />
            </div>
          )}
        </article>
      ))}
    </section>
  );
}
export function RecordBook({
  state,
  patch,
  projects,
  projectId,
  switchProject,
  newProject,
  copy,
}: any) {
  const r = state.record || {},
    set = (k: string, v: string) => patch({ record: { ...r, [k]: v } });
  return (
    <section className="studio-pane">
      <h2>制作記録</h2>
      <label className="field">
        プロジェクトライブラリ
        <select
          value={projectId}
          onChange={(e) => switchProject(e.target.value)}
        >
          {projects.map((p: any) => (
            <option key={p.id} value={p.id}>
              {p.id === projectId ? state.projectName : p.name}
            </option>
          ))}
        </select>
      </label>
      <div className="action-row">
        <button className="button subtle" onClick={() => newProject(false)}>
          新規プロジェクト
        </button>
        <button className="button subtle" onClick={() => newProject(true)}>
          画像セットごと複製
        </button>
      </div>
      <h3>{state.projectName}</h3>
      <p>
        {state.objective.primary} ／ 学習先{" "}
        {state.destinationCustom || state.destination} ／ 生成環境{" "}
        {state.creatorCustom || state.creator} ／ 設計 {state.objective.count}{" "}
        枚 ／ 採用{" "}
        {state.plan.filter((x: any) => x.status === "adopted").length} 枚
      </p>
      <div className="form-grid">
        <Text
          label="LoRA名"
          value={state.projectName}
          onChange={(v: string) => patch({ projectName: v })}
        />
        {Object.entries({
          date: "制作日",
          version: "バージョン",
          trainingCount: "実際に学習した枚数",
          training: "学習設定",
          trigger: "トリガーワード",
          strength: "推奨強度",
          features: "得意な表現",
          cautions: "使用上の注意",
          url: "公開URL",
          memo: "自由メモ",
        }).map(([k, label]) => (
          <Text
            key={k}
            type={
              k === "date" ? "date" : k === "trainingCount" ? "number" : "text"
            }
            label={label}
            value={r[k]}
            onChange={(v: string) => set(k, v)}
          />
        ))}
      </div>
      <h3>公開用説明文</h3>
      {Object.entries(publication(state)).map(([lang, text]) => (
        <details className="studio-fold" key={lang}>
          <summary>{lang}</summary>
          <pre>{text}</pre>
          <button
            className="button subtle"
            onClick={() => copy(text, "説明文をコピーしました")}
          >
            コピー
          </button>
        </details>
      ))}
    </section>
  );
}

"use client";
import { useEffect, useRef, useState } from "react";
import { PromptBody, copyPromptText } from "../prompt-body";
import { makeId } from "../../src/core.mjs";
import { persist } from "../../src/library.mjs";
import {
  defaultScatterSettings,
  generateScatter,
  labels,
  scatterList,
  scatterProject,
  scatterText,
} from "../../src/scatter.mjs";
import {
  emptyScatter,
  readScatter,
  scatterStorageKey,
} from "../../src/scatter-storage.mjs";
import "./scatter.css";

type Settings = ReturnType<typeof defaultScatterSettings>;
type Batch = ReturnType<typeof generateScatter>;
type Saved = {
  version: number;
  settings: Settings;
  presets: { name: string; settings: Settings }[];
  result: Batch | null;
};
type Range =
  | "sections"
  | "lengths"
  | "hair"
  | "outfits"
  | "backgrounds"
  | "frames"
  | "poses";
const counts = [6, 8, 10, 12, 15, 20];

function Chips({
  legend,
  options,
  selected,
  choose,
}: {
  legend: string;
  options: Record<string, string>;
  selected: string[];
  choose: (key: string) => void;
}) {
  return (
    <fieldset className="scatter-field">
      <legend>{legend}</legend>
      <div className="scatter-chips">
        {Object.entries(options).map(([id, name]) => (
          <button
            type="button"
            key={id}
            aria-pressed={selected.includes(id)}
            onClick={() => choose(id)}
          >
            {name}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function ScatterMaker() {
  const [data, setData] = useState<Saved>(emptyScatter);
  const [ready, setReady] = useState(false),
    [canSave, setCanSave] = useState(false);
  const [storageError, setStorageError] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [presetName, setPresetName] = useState("");
  const [custom, setCustom] = useState(false);
  const [countDraft, setCountDraft] = useState("12");
  const [drawing, setDrawing] = useState(false);
  const workerRef = useRef<Worker | null>(null);
  useEffect(() => () => workerRef.current?.terminate(), []);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const { settings, presets, result } = data;
  useEffect(() => {
    try {
      const saved = readScatter(localStorage.getItem(scatterStorageKey));
      setData(saved);
      setCustom(!counts.includes(saved.settings.count));
      setCountDraft(String(saved.settings.count));
      setCanSave(true);
    } catch {
      setStorageError(
        "前回の設定を読み込めませんでした。この画面の変更は保存されません。",
      );
    }
    setReady(true);
  }, []);
  useEffect(() => {
    if (!canSave) return;
    try {
      localStorage.setItem(scatterStorageKey, JSON.stringify(data));
      setStorageError("");
    } catch {
      setStorageError(
        "端末に保存できませんでした。必要なプロンプトをコピーしてください。",
      );
    }
  }, [data, canSave]);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 2400);
    return () => window.clearTimeout(timer);
  }, [notice]);

  function patch(changes: Partial<Settings>) {
    setData((current) => ({
      ...current,
      settings: { ...current.settings, ...changes },
    }));
    setError("");
  }
  function toggle(range: Range, id: string) {
    const current = settings[range];
    patch({
      [range]: current.includes(id)
        ? current.filter((x) => x !== id)
        : [...current, id],
    });
  }
  function chips(range: Range, legend: string) {
    return (
      <Chips
        legend={legend}
        options={labels[range]}
        selected={settings[range]}
        choose={(id) => toggle(range, id)}
      />
    );
  }
  function changeCount(value: string) {
    setCountDraft(value);
    const count = Number(value);
    if (Number.isInteger(count) && count >= 1 && count <= 200) patch({ count });
  }
  function generate() {
    if (
      custom &&
      (!countDraft.trim() || Number(countDraft) !== settings.count)
    ) {
      setError("枚数は1〜200の整数で入力してください。");
      return;
    }
    if (drawing) return;
    setError("");
    const seed = makeId("scatter");
    function finish(next: Batch) {
      setData((current) => ({ ...current, result: next }));
      setDrawing(false);
      requestAnimationFrame(() => {
        resultHeading.current?.focus({ preventScroll: true });
        if (window.matchMedia("(max-width: 780px)").matches)
          resultHeading.current?.scrollIntoView({
            block: "start",
            behavior: "instant",
          });
      });
    }
    function runLocally() {
      try {
        finish(generateScatter(settings, seed));
      } catch (e) {
        setDrawing(false);
        setError(e instanceof Error ? e.message : "条件を確認してください。");
      }
    }
    if (typeof Worker === "undefined") {
      runLocally();
      return;
    }
    try {
      const worker =
        workerRef.current ??
        new Worker(new URL("./draw.worker.mjs", import.meta.url), {
          type: "module",
        });
      workerRef.current = worker;
      worker.onmessage = ({ data }) => {
        if (data.result) finish(data.result);
        else {
          setDrawing(false);
          setError(data.error);
        }
      };
      worker.onerror = () => {
        worker.terminate();
        workerRef.current = null;
        runLocally();
      };
      setDrawing(true);
      worker.postMessage({ settings, seed });
    } catch {
      workerRef.current?.terminate();
      workerRef.current = null;
      runLocally();
    }
  }
  function savePreset() {
    const name = presetName.trim();
    if (!name) return;
    setData((current) => ({
      ...current,
      presets: [
        ...current.presets.filter((p) => p.name !== name),
        { name, settings: { ...settings } },
      ],
    }));
    setNotice("プリセットを保存しました");
  }
  function loadPreset(p: Saved["presets"][number]) {
    patch(p.settings);
    setCustom(!counts.includes(p.settings.count));
    setCountDraft(String(p.settings.count));
    setPresetName(p.name);
    setNotice("プリセットを読み込みました");
  }
  function copy(text: string) {
    void copyPromptText(
      text,
      () => setNotice("コピーしました"),
      () =>
        setNotice(
          "クリップボードに書き込めませんでした。本文を選択してコピーできます。",
        ),
    );
  }
  function handoff() {
    if (!result) return;
    try {
      persist(
        localStorage,
        makeId("project"),
        scatterProject(result, settings),
      );
      window.location.assign("../#design");
    } catch {
      setNotice("詳細設計用のプロジェクトを保存できませんでした。");
    }
  }
  const active = (id: string) => settings.sections.includes(id);
  const changed =
    result &&
    JSON.stringify({
      ...settings,
      base: "",
      useBase: false,
      combined: false,
    }) !== JSON.stringify(result.settings);
  return (
    <main className="scatter-page">
      <header className="scatter-mast">
        <a href="../">←　LoRA学習プロンプト工房</a>
      </header>
      <div className="scatter-shell">
        <header className="scatter-intro">
          <h1>散らしプロンプトメーカー</h1>
          <p>
            髪型・服装・構図など、画像ごとに変える部分だけをまとめて作れます。
          </p>
        </header>
        {storageError && (
          <p className="scatter-error" role="alert">
            {storageError}
          </p>
        )}
        <div className="scatter-workbench">
          <fieldset disabled={!ready || drawing} className="scatter-controls">
            <div className="scatter-control-head">
              <h2>差分の設定</h2>
              <button className="button primary" onClick={generate}>
                {drawing ? "生成中…" : `${settings.count}枚を生成`}
              </button>
            </div>
            {chips("sections", "散らす項目")}
            {active("hair") && (
              <section className="scatter-range">
                <h3>髪型</h3>
                {chips("lengths", "髪の長さ")}
                <label className="scatter-check">
                  <input
                    type="checkbox"
                    checked={settings.emitLength}
                    onChange={(e) => patch({ emitLength: e.target.checked })}
                  />
                  長さを差分にも書く
                </label>
                {chips("hair", "散らす要素")}
              </section>
            )}
            {active("expression") && (
              <Chips
                legend="表情の範囲"
                options={labels.emotion}
                selected={[settings.emotion]}
                choose={(emotion) => patch({ emotion })}
              />
            )}
            {active("outfit") && chips("outfits", "服装のジャンル")}
            {active("background") && (
              <div>
                {chips("backgrounds", "背景の範囲")}
                <button
                  className="scatter-text-action"
                  onClick={() =>
                    patch({
                      sections: settings.sections.filter(
                        (x) => x !== "background",
                      ),
                    })
                  }
                >
                  背景なしにする
                </button>
              </div>
            )}
            {active("distance") && chips("frames", "撮影距離")}
            {active("pose") && (
              <div>
                {chips("poses", "ポーズの範囲")}
                <button
                  className="scatter-text-action"
                  onClick={() => patch({ poses: Object.keys(labels.poses) })}
                >
                  おまかせ（全範囲）
                </button>
              </div>
            )}
            <fieldset className="scatter-field">
              <legend>生成枚数</legend>
              <div className="scatter-chips">
                {counts.map((n) => (
                  <button
                    key={n}
                    aria-pressed={!custom && settings.count === n}
                    onClick={() => {
                      setCustom(false);
                      changeCount(String(n));
                    }}
                  >
                    {n}枚
                  </button>
                ))}
                <button
                  aria-pressed={custom}
                  onClick={() => {
                    setCustom(true);
                    setCountDraft(String(settings.count));
                  }}
                >
                  自由指定
                </button>
              </div>
              {custom && (
                <label className="field">
                  枚数（1〜200）
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={countDraft}
                    onChange={(e) => changeCount(e.target.value)}
                  />
                </label>
              )}
            </fieldset>
            <label className="scatter-check">
              <input
                type="checkbox"
                checked={settings.useBase}
                onChange={(e) =>
                  patch({
                    useBase: e.target.checked,
                    combined: e.target.checked,
                  })
                }
              />
              共通プロンプトを使う
            </label>
            {settings.useBase && (
              <label className="field">
                共通プロンプト
                <textarea
                  value={settings.base}
                  onChange={(e) => patch({ base: e.target.value })}
                  placeholder="画風・品質・素体などの共通部分"
                />
              </label>
            )}
            <button
              className="button primary scatter-submit"
              onClick={generate}
            >
              差分プロンプトを生成　→
            </button>
            {error && (
              <p className="scatter-error" role="alert">
                {error}
              </p>
            )}
            <details className="scatter-presets">
              <summary>
                よく使う設定 {presets.length > 0 && `（${presets.length}件）`}
              </summary>
              {presets.map((p) => (
                <div key={p.name} className="scatter-preset-row">
                  <button onClick={() => loadPreset(p)}>{p.name}を読込</button>
                  <button
                    aria-label={p.name + "を削除"}
                    onClick={() =>
                      setData((c) => ({
                        ...c,
                        presets: c.presets.filter((x) => x.name !== p.name),
                      }))
                    }
                  >
                    削除
                  </button>
                </div>
              ))}
              <label className="field">
                プリセット名
                <input
                  value={presetName}
                  onChange={(e) => setPresetName(e.target.value)}
                />
              </label>
              <button
                className="button subtle"
                disabled={!presetName.trim() || !canSave}
                onClick={savePreset}
              >
                {presets.some((p) => p.name === presetName.trim())
                  ? "設定を上書き保存"
                  : "現在の設定を保存"}
              </button>
            </details>
          </fieldset>
          <section
            className="scatter-results"
            aria-labelledby="scatter-result-heading"
          >
            <h2 id="scatter-result-heading" ref={resultHeading} tabIndex={-1}>
              生成結果 {result && <small>{result.rows.length}枚</small>}
            </h2>
            {!result ? (
              <div className="scatter-empty">
                <span aria-hidden="true">✎</span>
                <p>
                  「{settings.count}枚を生成」を押すと、ここに差分が並びます。
                </p>
              </div>
            ) : (
              <>
                {changed && (
                  <p role="status">
                    前回の生成結果です。変更した範囲は次の生成で反映されます。
                  </p>
                )}
                {settings.useBase && (
                  <Chips
                    legend="コピーする本文"
                    options={{ delta: "差分のみ", both: "共通＋差分" }}
                    selected={[settings.combined ? "both" : "delta"]}
                    choose={(id) => patch({ combined: id === "both" })}
                  />
                )}
                <div className="scatter-actions">
                  <button
                    className="button subtle"
                    onClick={() => copy(scatterList(result.rows, settings))}
                  >
                    全件コピー
                  </button>
                  <button
                    className="button subtle"
                    onClick={() =>
                      copy(scatterList(result.rows, settings, true))
                    }
                  >
                    Markdown一覧コピー
                  </button>
                </div>
                <details className="scatter-presets scatter-markdown">
                  <summary>Markdown一覧を表示</summary>
                  <pre>{scatterList(result.rows, settings, true)}</pre>
                </details>
                {result.warnings.length > 0 && (
                  <details className="scatter-presets">
                    <summary>配分の調整内容</summary>
                    {result.warnings.map((w) => (
                      <p key={w}>{w}</p>
                    ))}
                  </details>
                )}
                <div className="scatter-cards">
                  {result.rows.map((row) => (
                    <article key={row.id} className="prompt-card">
                      <PromptBody
                        label={`No. ${String(row.number).padStart(2, "0")}`}
                        text={scatterText(row.delta, settings)}
                        onCopy={() => copy(scatterText(row.delta, settings))}
                      />
                    </article>
                  ))}
                </div>
                <button className="button subtle" onClick={handoff}>
                  新規プロジェクトにして詳細設計へ
                </button>
              </>
            )}
          </section>
        </div>
      </div>
      <div
        role="status"
        aria-live="polite"
        className={`toast ${notice ? "show" : ""}`}
      >
        {notice}
      </div>
    </main>
  );
}

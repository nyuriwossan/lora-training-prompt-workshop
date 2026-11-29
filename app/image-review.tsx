"use client";
import { useState } from "react";
import { Photo } from "./photo";
import { hairFields, poseFields } from "../src/studio.mjs";
import { compatible } from "../src/constraints.mjs";
export function ImageReview({ row, state, choices, onPatch, onReplace }: any) {
  const [reviewOpen, setReviewOpen] = useState(false);
  return (
    <details
      className="studio-fold"
      onToggle={(e) => setReviewOpen(e.currentTarget.open)}
    >
      <summary>画像の設計と生成結果</summary>
      {reviewOpen && (
        <>
          <Photo
            id={row.photoId}
            save={(photoId: string) => onPatch(row.id, { photoId })}
          />
          <p>
            共通特徴：
            {state.rawBase ||
              state.contract.required.map((x: any) => x.text).join(", ") ||
              state.objective.primary}
          </p>
          <div className="studio-chips">
            {[
              ["髪型", hairFields],
              [
                "衣装",
                ["outfit", "fabric", "ornament", "garmentColor", "silhouette"],
              ],
              [
                "背景",
                [
                  "background",
                  "eras",
                  "architecture",
                  "times",
                  "weather",
                  "seasons",
                  "densities",
                  "primaryLights",
                ],
              ],
              ["ポーズ・構図", poseFields],
            ].map(([label, ids]: any) => (
              <button
                key={label}
                disabled={row.locked || row.status !== "uncreated"}
                onClick={() => onReplace(row.id, ids)}
              >
                {label}だけ再抽選
              </button>
            ))}
          </div>
          {Object.keys(row.attributes).map((id) => {
            const c = state.categories.find((c: any) => c.id === id);
            if (!c) return null;
            const locked = (row.locks || []).includes(id);
            const allowed = c.choices.filter(
              (x: any) =>
                x.enabled &&
                (c.mode !== "fixed" || x.id === c.fixedChoiceId) &&
                compatible(
                  { ...row.attributes, [id]: x.id },
                  choices,
                  state.constraints.forbiddenPairs,
                ),
            );
            return (
              <div key={id} className="review-field">
                <strong>{c.label}</strong>
                <label>
                  予定
                  <select
                    disabled={
                      row.locked || locked || row.status !== "uncreated"
                    }
                    value={row.attributes[id]}
                    onChange={(e) =>
                      onPatch(row.id, {
                        attributes: { ...row.attributes, [id]: e.target.value },
                      })
                    }
                  >
                    {allowed.map((x: any) => (
                      <option key={x.id} value={x.id}>
                        {x.labelJa}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  実際
                  <select
                    value={row.actual?.[id] || ""}
                    onChange={(e) =>
                      onPatch(row.id, {
                        actual: { ...row.actual, [id]: e.target.value },
                      })
                    }
                  >
                    <option value="">未確認</option>
                    {c.choices.map((x: any) => (
                      <option key={x.id} value={x.id}>
                        {x.labelJa}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className="button subtle"
                  aria-pressed={locked}
                  onClick={() =>
                    onPatch(row.id, {
                      locks: locked
                        ? row.locks.filter((k: string) => k !== id)
                        : [...(row.locks || []), id],
                    })
                  }
                >
                  {locked ? "ロック中" : "ロック"}
                </button>
              </div>
            );
          })}
          <button
            className="button subtle"
            onClick={() => onPatch(row.id, { actual: { ...row.attributes } })}
          >
            画像を確認し、全属性が予定どおりと記録
          </button>
        </>
      )}
    </details>
  );
}

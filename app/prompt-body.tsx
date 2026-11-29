import type { ReactNode } from "react";

export async function copyPromptText(
  text: string,
  success: () => void,
  failure: () => void,
) {
  try {
    await navigator.clipboard.writeText(text);
    success();
  } catch {
    failure();
  }
}

export function PromptBody({
  text,
  onCopy,
  label = "Prompt",
  badge,
}: {
  text: string;
  onCopy: () => void;
  label?: string;
  badge?: ReactNode;
}) {
  return (
    <div className="prompt-block">
      <div>
        <span>{label}</span>
        {badge}
      </div>
      <code>{text}</code>
      <button type="button" className="button copy" onClick={onCopy}>
        プロンプトをコピー
      </button>
    </div>
  );
}

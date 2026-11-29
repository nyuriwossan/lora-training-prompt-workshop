import type { Metadata } from "next";
import { ScatterMaker } from "./scatter-maker";
export const metadata: Metadata = {
  title: "散らしプロンプトメーカー | LoRA学習プロンプト工房",
};
export default function ScatterPage() {
  return <ScatterMaker />;
}

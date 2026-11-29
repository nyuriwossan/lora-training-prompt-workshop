import { generateScatter } from "../../src/scatter.mjs";

self.onmessage = ({ data }) => {
  try {
    self.postMessage({ result: generateScatter(data.settings, data.seed) });
  } catch (error) {
    self.postMessage({
      error:
        error instanceof Error ? error.message : "条件を確認してください。",
    });
  }
};

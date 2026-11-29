import { makeId, parseState, serializeState } from "./core.mjs";
import { newStudio, studioCategories } from "./studio.mjs";
const prefix = "lora-workshop-v1/project/",
  activeKey = "lora-workshop-v1/active";
export function listProjects(store) {
  return Object.keys(store)
    .filter((k) => k.startsWith(prefix))
    .map((k) => {
      let name;
      try {
        name = JSON.parse(store.getItem(k)).projectName;
      } catch {
        name = "読み込みエラー";
      }
      return { id: k.slice(prefix.length), name: name || "無題" };
    });
}
export function prepare(json) {
  const project = parseState(json);
  if (project.studio) return project;
  const defaults = newStudio();
  const integrated = studioCategories();
  const ids = new Set(project.categories.map((c) => c.id));
  const categories = project.categories.map((c) => {
    const dictionary = integrated.find((x) => x.id === c.id);
    if (!dictionary) return c;
    const matched = new Set();
    const choices = c.choices.map((x) => {
      const candidate = dictionary.choices.find(
        (d) => d.promptText === x.promptText || d.labelJa === x.labelJa,
      );
      if (!candidate) return x;
      matched.add(candidate.id);
      return { ...candidate, ...x };
    });
    return {
      ...c,
      choices: [
        ...choices,
        ...dictionary.choices
          .filter((x) => !matched.has(x.id))
          .map((x) => ({ ...x, enabled: false })),
      ],
    };
  });
  return {
    ...defaults,
    ...project,
    studio: true,
    profile: "自由設計",
    categories: [...categories, ...integrated.filter((c) => !ids.has(c.id))],
  };
}
export function restore(store, id = store.getItem(activeKey)) {
  if (id) {
    const json = store.getItem(prefix + id);
    if (!json)
      throw new Error(
        "保存プロジェクトが見つかりません。JSONバックアップを読み込んでください。",
      );
    return { id, state: prepare(json) };
  }
  const old = store.getItem("lora-workshop-project");
  return { id: makeId("project"), state: old ? prepare(old) : newStudio() };
}
export function persist(store, id, state) {
  store.setItem(prefix + id, serializeState(state));
  store.setItem(activeKey, id);
}

// Report repeated pairings only when both values vary across the observed set.
export function pairedBias(rows, categories, observed = false) {
  const axes = [
    ["hairLength", "outfit"],
    ["expression", "hairColor"],
    ["distance", "bangs"],
    ["baseCut", "outfit"],
    ["distance", "background"],
  ];
  const selected = observed ? rows.filter((r) => r.status === "adopted") : rows;
  const labels = new Map(
    categories.flatMap((c) => c.choices.map((x) => [x.id, x.labelJa])),
  );
  const result = [];
  for (const [a, b] of axes) {
    const pairs = selected
      .map((r) => (observed ? r.actual : r.attributes) || {})
      .filter((v) => v[a] && v[b]);
    if (
      new Set(pairs.map((v) => v[a])).size < 2 ||
      new Set(pairs.map((v) => v[b])).size < 2
    )
      continue;
    for (const value of new Set(pairs.map((v) => v[a]))) {
      const group = pairs.filter((v) => v[a] === value);
      if (group.length >= 2 && group.every((v) => v[b] === group[0][b]))
        result.push(
          labels.get(value) +
            " " +
            group.length +
            "枚すべてが「" +
            labels.get(group[0][b]) +
            "」です。",
        );
    }
  }
  return result;
}

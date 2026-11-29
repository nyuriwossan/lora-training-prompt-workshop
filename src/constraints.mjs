const lengths = [
  "buzz",
  "very_short",
  "short",
  "chin",
  "shoulder",
  "medium",
  "long",
  "very_long",
];
const cuts = {
  crop: [0, 2],
  pixie: [1, 2],
  mushroom: [1, 3],
  layered_short: [1, 3],
  bob: [3, 4],
  lob: [3, 4],
  wolf: [2, 7],
  shag: [2, 7],
  straight: [5, 7],
  layered_long: [5, 7],
};
const frames = [
  "face_close_up",
  "headshot",
  "bust_shot",
  "upper_body",
  "waist_up",
  "knee_up",
  "full_body",
  "wide",
];
export const personOnly = new Set([
  "garmentColor",
  "silhouette",
  "fabric",
  "ornament",
  "genderPresentation",
  "ageImpression",
  "faceShape",
  "hairColor",
  "hairLength",
  "baseCut",
  "bangs",
  "outfit",
  "eyeShape",
  "expression",
  "bodyDirection",
  "posture",
  "action",
  "gaze",
  "hairTexture",
  "arrangement",
  "nape",
  "sideHair",
  "skinTone",
  "parting",
]);
export const drawOrder = [
  "world",
  "subject",
  "hairLength",
  "distance",
  "posture",
  "baseCut",
  "nape",
  "bangs",
  "arrangement",
  "action",
];
export function compatible(attrs, index, forbidden = []) {
  const get = (id) => index[attrs[id]]?.key;
  if (
    forbidden.some(
      ({ a, b }) =>
        a &&
        b &&
        Object.values(attrs).includes(a) &&
        Object.values(attrs).includes(b),
    )
  )
    return false;
  const length = lengths.indexOf(get("hairLength")),
    cut = get("baseCut"),
    bang = get("bangs"),
    arr = get("arrangement");
  if (length >= 0) {
    if (cuts[cut] && (length < cuts[cut][0] || length > cuts[cut][1]))
      return false;
    if (arr && arr !== "loose" && length < (arr === "half_up" ? 3 : 4))
      return false;
    if (
      (length === 0 && bang && bang !== "none") ||
      (length === 1 &&
        bang &&
        !["none", "short", "wispy", "asymmetrical"].includes(bang))
    )
      return false;
    if (
      (length < 3 && get("sideHair") === "long_sidelocks") ||
      (length < 2 && get("nape") === "long")
    )
      return false;
  }
  if (
    get("nape") === "shaved" &&
    ["straight", "layered_long", "wolf"].includes(cut)
  )
    return false;
  const world = get("world");
  if (
    world &&
    ["outfit", "fabric", "background", "action"].some(
      (id) =>
        index[attrs[id]]?.worlds?.length &&
        !index[attrs[id]].worlds.includes(world),
    )
  )
    return false;
  const frame = frames.indexOf(get("distance")),
    action = index[attrs.action],
    posture = get("posture");
  if (frame >= 0 && action?.minFrame > [0, 1, 2, 2, 3, 4, 4, 4][frame])
    return false;
  if (
    frame >= 0 &&
    frame < 5 &&
    [
      "walking",
      "kneeling",
      "one_knee_kneeling",
      "crouching",
      "squatting",
      "bridge",
    ].includes(posture)
  )
    return false;
  if (
    action &&
    posture &&
    action.groups?.[0] &&
    posture !== action.groups[0] &&
    !(posture === "kneeling" && action.key === "seiza")
  )
    return false;
  if (
    ["landscape", "object"].includes(get("subject")) &&
    Object.keys(attrs).some((id) => personOnly.has(id))
  )
    return false;
  return true;
}

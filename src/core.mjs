import {
  CATEGORY_DEFINITIONS,
  DETAIL_CATEGORY_DEFINITIONS,
  FACE_CATEGORY_ORDER,
  OBJECTIVE_MIGRATIONS,
  makeDefaultCategories,
} from "./face-data.mjs";

import { compatible, drawOrder, personOnly } from "./constraints.mjs";
export { CATEGORY_DEFINITIONS, DETAIL_CATEGORY_DEFINITIONS };
export const SCHEMA_VERSION = "1.0.0";

export const SENSITIVE_TERMS = [
  ["bust portrait", "head-and-shoulders portrait"],
  ["bust-up", "upper-body portrait"],
  ["adult male style", "mature-looking man"],
  ["adult man", "man in his twenties"],
  ["adult male", "male character in his twenties"],
  ["bust", "upper-body portrait"],
  ["adult", "character in their twenties"],
];

export function makeId(prefix = "item") {
  const cryptoId = globalThis.crypto?.randomUUID?.();
  return `${prefix}_${cryptoId || `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`}`;
}

export function hashSeed(value) {
  let hash = 2166136261;
  for (const char of String(value)) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function seededRandom(seed) {
  let value = hashSeed(seed);
  return () => {
    value += 0x6d2b79f5;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(values, random) {
  const copy = [...values];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
  }
  return copy;
}

export function normalizePhrase(value) {
  return String(value || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/^[\s,]+|[\s,]+$/g, "")
    .trim();
}

export function parsePhraseList(value) {
  const source = Array.isArray(value) ? value : String(value || "").split(/[\n,]+/);
  const seen = new Set();
  return source.map((item) => String(item || "").trim()).filter((item) => {
    const key = normalizePhrase(item);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function categoryMode(category) {
  if (["fixed", "distributed", "disabled"].includes(category?.mode)) return category.mode;
  return category?.enabled === false ? "disabled" : "distributed";
}

export function categoryIsActive(category) {
  return categoryMode(category) !== "disabled";
}

function usableChoices(category) {
  return (category?.choices || []).filter((choice) => choice.enabled !== false && choice.promptText?.trim());
}

export function allocateCounts(choices, total) {
  const enabled = choices.filter((choice) => choice.enabled !== false && choice.promptText?.trim());
  if (!Number.isInteger(total) || total < 1) throw new Error("生成本数は1以上の整数にしてください。");
  if (!enabled.length) throw new Error("有効な候補がありません。候補を追加するか、有効に切り替えてください。");
  const normalized = enabled.map((choice) => {
    const minimum = Math.max(0, Number(choice.minCount) || 0);
    const maximum = choice.maxCount === null || choice.maxCount === "" || choice.maxCount === undefined ? total : Number(choice.maxCount);
    if(!Number.isInteger(minimum) || !Number.isInteger(maximum)) throw new Error("最低・最大件数は整数で指定してください。");
    if (maximum < minimum) throw new Error(`「${choice.labelJa || choice.promptText}」の最大件数が最低件数より小さくなっています。`);
    return { ...choice, minimum, maximum: Math.min(total, maximum), weight: Math.max(0, Number(choice.targetPercent) || 0) };
  });
  if (normalized.reduce((sum, item) => sum + item.minimum, 0) > total) throw new Error("最低使用件数の合計が生成本数を超えています。最低件数を減らしてください。");
  if (normalized.reduce((sum, item) => sum + item.maximum, 0) < total) throw new Error("最大使用件数の合計が生成本数に届きません。最大件数を増やしてください。");
  const weightTotal = normalized.reduce((sum, item) => sum + item.weight, 0);
  const rows = normalized.map((item) => {
    const raw = total * (weightTotal ? item.weight / weightTotal : 1 / normalized.length);
    return { ...item, raw, count: Math.min(item.maximum, Math.max(item.minimum, Math.floor(raw))) };
  });
  let assigned = rows.reduce((sum, item) => sum + item.count, 0);
  while (assigned < total) {
    const candidate = rows.filter((item) => item.count < item.maximum)
      .sort((a, b) => (b.raw - b.count) - (a.raw - a.count) || Number(b.recommended===true)-Number(a.recommended===true) || String(a.id).localeCompare(String(b.id)))[0];
    if (!candidate) throw new Error("件数制約を満たせません。最低・最大件数を見直してください。");
    candidate.count += 1;
    assigned += 1;
  }
  while (assigned > total) {
    const candidate = rows.filter((item) => item.count > item.minimum)
      .sort((a, b) => (a.raw - a.count) - (b.raw - b.count) || String(a.id).localeCompare(String(b.id)))[0];
    if (!candidate) throw new Error("件数制約を満たせません。最低・最大件数を見直してください。");
    candidate.count -= 1;
    assigned -= 1;
  }
  return Object.fromEntries(rows.map((item) => [item.id, item.count]));
}

function exceedsRun(rows, category, id, limit) {
  if (!limit || rows.length < limit) return false;
  return rows.slice(-limit).every(row => row.attributes[category] === id);
}

export function generatePlan({categories,total,seed,constraints={},startNumber=1,previous=[]}) {
  if (!Number.isInteger(total) || total<1 || total>200) throw new Error("生成枚数は1〜200の整数で指定してください。");
  const active=categories.filter(categoryIsActive);
  const index=choiceIndex(active);
  const rank=c=>drawOrder.includes(c.id)?drawOrder.indexOf(c.id):drawOrder.length;
  active.sort((a,b)=>rank(a)-rank(b) || (b.priority||0)-(a.priority||0));
  if (!active.length) throw new Error("固定または分散する属性を選んでください。");
  const fixedAttrs=Object.fromEntries(active.filter(c=>categoryMode(c)==="fixed").map(c=>[c.id,c.fixedChoiceId || usableChoices(c)[0]?.id]));
  if(!compatible(fixedAttrs,index,constraints.forbiddenPairs)){
    const conflicts=Object.keys(fixedAttrs).filter(id=>{
      const others={...fixedAttrs};delete others[id];
      return compatible(others,index,constraints.forbiddenPairs);
    });
    const names=(conflicts.length?conflicts:Object.keys(fixedAttrs)).map(id=>index[fixedAttrs[id]]?.labelJa||id);
    throw new Error("固定条件「"+names.join("・")+"」が両立しません。該当する固定を解除するか、禁止ペアを変更してください。");
  }
  const excluded=[];
  const pools=active.map(c=>{
    const fixed=categoryMode(c)==="fixed";
    let options=usableChoices(c).filter(x=>!fixed || x.id===c.fixedChoiceId || !c.fixedChoiceId && x===usableChoices(c)[0]);
    const incompatible=options.filter(x=>!compatible({...fixedAttrs,[c.id]:x.id},index,constraints.forbiddenPairs));
    if(incompatible.some(x=>x.minCount>0))throw new Error(c.label+"の最低件数と固定条件が両立しません。固定値・禁止ペアを確認してください。");
    if(incompatible.length)excluded.push(c.label+"は固定条件・禁止ペアに適合しない"+incompatible.length+"候補を配分から除外しました。");
    options=options.filter(x=>!incompatible.includes(x));
    if(!options.length)throw new Error(c.label+"の候補がありません。固定値、髪の長さ、世界観、禁止ペアまたは選択範囲を確認してください。");
    const targets=allocateCounts(options.map((x,i)=>({...x,targetPercent: ["equal","random"].includes(constraints.distributionMode)?1:constraints.distributionMode==="axis" && i===0?50:x.targetPercent})),total);
    return {c,options,targets,fixed};
  });
  let best, bestLoss=Infinity, failed="";
  for(let attempt=0;attempt<16;attempt++){
    const random=seededRandom(seed+":"+attempt), rows=[],counts={},pairs=new Map(),signatures=new Set();
    let valid=true;
    for(let i=0;i<total;i++){
      const attrs={};
      let budget=1500;
      function fill(depth){
        if(depth===pools.length)return true;
        if(--budget<0)return false;
        const {c,options,targets,fixed}=pools[depth];
        const nonPerson=["object","landscape"].includes(index[attrs.subject]?.key);
        if(nonPerson && !fixed && personOnly.has(c.id))return fill(depth+1);
        const selected=Object.values(attrs);
        const candidates=[];
        for(const x of options){
          const used=counts[x.id]||0;
          if(used>=Number(x.maxCount??total) && x.maxCount!=="")continue;
          if(!fixed && exceedsRun([...previous,...rows],c.id,x.id,constraints.maxConsecutive?.[c.id]))continue;
          attrs[c.id]=x.id;
          if(!compatible(attrs,index,constraints.forbiddenPairs)){delete attrs[c.id];continue;}
          delete attrs[c.id];
          const deficit=targets[x.id]-used;
          const repeat=selected.reduce((sum,id)=>sum+(pairs.get(id+"|"+x.id)||0),0);
          const urgent=(x.minCount||0)-used>=total-i;
          const mix=constraints.worldMode==="世界観ミックス" && x.worlds?.length && selected.some(id=>index[id]?.worlds?.length && !index[id].worlds.some(w=>x.worlds.includes(w)))?2:0;
          const duplicate=depth===pools.length-1 && signatures.has([...selected,x.id].join("|"))?30:0;
          const score=mix-duplicate+(urgent?100000:0)+(deficit>0?1000:0)+(targets[x.id]*(i+1)/total-used)*6-repeat*0.85+random();
          candidates.push({id:x.id,score});
        }
        candidates.sort((a,b)=>b.score-a.score);
        if(!candidates.length)failed=c.label;
        for(const item of candidates){
          attrs[c.id]=item.id;
          if(fill(depth+1))return true;
          delete attrs[c.id];
          if(budget<0)break;
        }
        return false;
      }
      if(!fill(0)){valid=false;break;}
      const ids=Object.values(attrs);
      signatures.add(ids.join("|"));
      ids.forEach((id,j)=>{counts[id]=(counts[id]||0)+1;for(const prior of ids.slice(0,j)){const k=prior+"|"+id;pairs.set(k,(pairs.get(k)||0)+1);}});
      rows.push({id:"prompt_"+(startNumber+i)+"_"+hashSeed(seed+":"+(startNumber+i)),number:startNumber+i,attributes:attrs,actual:{},locks:[],status:"uncreated",note:"",locked:false,rejectionReasons:[],adjustmentLog:[]});
    }
    if(!valid)continue;
    const warnings=[...excluded];
    let loss=0;
    for(const {c,options,targets} of pools){
      const delta=options.reduce((n,x)=>n+Math.max(0,targets[x.id]-(counts[x.id]||0)),0);
      if(options.some(x=>(counts[x.id]||0)<(x.minCount||0))){valid=false;failed=c.label;break;}
      if(delta) warnings.push(c.label+"は適合条件・件数制約を優先し、目標配分から"+delta+"枚を振り替えました。");
      loss+=delta*(1+(Number(c.priority)||0));
    }
    if(valid && loss<bestLoss){bestLoss=loss;best={rows,warnings};}
    if(bestLoss===0)break;
  }
  if(!best)throw new Error("「"+failed+"」を含む条件で計画を作れません。固定値、髪の長さ、世界観、禁止ペア、最低・最大件数または連続上限を見直してください。");
  return best;
}

export function choiceIndex(categories) {
  return Object.fromEntries(categories.flatMap((category) => category.choices.map((choice) => [choice.id, {
    ...choice,
    categoryId: category.id,
    categoryLabel: category.label,
    categoryMode: categoryMode(category),
  }])));
}

export function formatWeighted(text, weight, mode) {
  if(mode==="novelai4" && Number.isFinite(Number(weight)) && Number(weight)!==1)return Number(weight)+"::"+text+"::";
  const numericWeight = Number(weight) || 1;
  if (!text?.trim()) return "";
  if (mode === "numeric" && Math.abs(numericWeight - 1) > 0.001) return `(${text.trim()}:${numericWeight.toFixed(2)})`;
  if (mode === "parentheses" && numericWeight > 1.15) return `((${text.trim()}))`;
  if (mode === "parentheses" && numericWeight > 1.02) return `(${text.trim()})`;
  return text.trim();
}

export function detectSensitive(text) {
  const lower = String(text).toLowerCase();
  return SENSITIVE_TERMS.filter(([term]) => new RegExp(`(^|[^a-z])${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z]|$)`, "i").test(lower))
    .map(([term, replacement]) => ({ term, replacement }));
}

function splitPromptText(text) {
  return String(text || "").split(/[\n,]+/).map((item) => item.trim()).filter(Boolean);
}

function removePromptConflicts(entries) {
  let kept = [...entries];
  const adjustments = [];
  const has = (...patterns) => kept.some((entry) => patterns.some((pattern) => normalizePhrase(entry.text).includes(pattern)));
  const remove = (patterns, reason) => {
    const removed = kept.filter((entry) => patterns.some((pattern) => normalizePhrase(entry.text).includes(pattern)));
    if (!removed.length) return;
    kept = kept.filter((entry) => !removed.includes(entry));
    adjustments.push(`${reason}: ${removed.map((entry) => entry.text).join(" / ")}を除外`);
  };

  const leftProfile = has("full left profile", "side profile facing left");
  const rightProfile = has("full right profile", "side profile facing right");
  const rear = has("rear three-quarter view", "body turned away from the viewer");
  if (leftProfile || rightProfile || rear) {
    remove(["front view", "face oriented toward the camera", "symmetrical facial visibility", "both eyes visible", "both ears visible"], "角度矛盾を調整");
  }
  if (leftProfile) remove(["looking to the right", "looking at viewer"], "左横顔と視線の矛盾を調整");
  if (rightProfile) remove(["looking to the left", "looking at viewer"], "右横顔と視線の矛盾を調整");
  if (rear) remove(["looking straight ahead", "looking at viewer"], "振り向きと正面指定の矛盾を調整");
  if (has("eyes closed")) remove(["looking at viewer"], "閉じた目と視線の矛盾を調整");
  if (has("downcast eyes") && has("head tilted upward", "chin raised")) remove(["looking upward"], "伏し目と見上げの矛盾を調整");
  if (has("extreme close portrait", "face occupying most of the frame")) {
    remove(["waist-up portrait", "upper-body portrait", "upper torso visible", "arms visible"], "構図の矛盾を調整");
  }
  if (has("very short hair", "short hair")) remove(["semi-long hair", "long hair", "waist-length hair"], "髪の長さの矛盾を調整");
  if (has("no bangs", "forehead visible")) remove(["bangs covering the eyes", "hair covering one eye", "bangs between the eyes", "long bangs"], "前髪の矛盾を調整");
  if (has("closed mouth", "closed-mouth smile")) remove(["open mouth", "wide-open mouth"], "口元の矛盾を調整");
  if (has("expressionless", "neutral expression")) remove(["laughing", "wide smile"], "表情の矛盾を調整");
  if (has("plain white background", "plain gray background", "plain beige background", "plain dark background")) {
    remove(["bedroom background", "living room background", "study room background", "cafe background"], "背景の矛盾を調整");
  }
  return { entries: kept, adjustments };
}

function removeByPhraseList(entries, values) {
  const forbidden = new Set(parsePhraseList(values).map(normalizePhrase));
  if (!forbidden.size) return { entries, removed: [] };
  const removed = entries.filter((entry) => forbidden.has(normalizePhrase(entry.text)));
  return { entries: entries.filter((entry) => !removed.includes(entry)), removed };
}

function categoryOrder(state) {
  const requested = Array.isArray(state.outputOrder) ? state.outputOrder : [];
  return [...new Set([...requested, ...FACE_CATEGORY_ORDER, ...(state.categories || []).map((category) => category.id)])];
}

function categoryPromptEntries(row, state, index) {
  const activeIds = new Set(state.categories.filter(categoryIsActive).map((category) => category.id));
  const entries = [];
  for (const categoryId of categoryOrder(state)) {
    if (!activeIds.has(categoryId)) continue;
    const selected = index[row.attributes?.[categoryId]];
    if (!selected || selected.includeInPrompt === false) continue;
    const text = selected.intensityTags?.[selected.intensityLevel] || selected.promptText;
    splitPromptText(text).forEach((fragment) => entries.push({ text: fragment, weight: selected.promptWeight, source: categoryId }));
  }
  return entries;
}

export function buildCaption(row, state, index=choiceIndex(state.categories || [])) {
  const settings = state.captionSettings || {};
  if (settings.enabled === false) return "";
  const includeIds = new Set(settings.includeCategoryIds || ["hairColor", "hairLength", "hairStyle", "eyeColor", "outfit", "distance", "expression", "background"]);
  const entries = [];
  parsePhraseList(settings.triggerWord || "").forEach((text) => entries.push({ text }));
  for (const categoryId of categoryOrder(state)) {
    if (!includeIds.has(categoryId)) continue;
    const selected = index[row.attributes?.[categoryId]];
    if (!selected || selected.includeInCaption === false || !selected.promptText?.trim()) continue;
    splitPromptText(selected.promptText).forEach((text) => entries.push({ text }));
  }
  const excluded = new Set(parsePhraseList(state.phrasePolicy?.captionExclusions).map(normalizePhrase));
  const seen = new Set();
  return entries.map((entry) => entry.text.trim()).filter((text) => {
    const key = normalizePhrase(text);
    if (!key || excluded.has(key) || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).join(", ");
}

export function buildPrompt(row, state, index=choiceIndex(state.categories || [])) {
  let entries = [];
  const add = (text, weight = 1, source = "contract") => {
    splitPromptText(text).forEach((fragment) => entries.push({ text: fragment, weight, source }));
  };
  parsePhraseList(state.phrasePolicy?.sourceTriggerWords).forEach((text) => add(text, 1, "sourceTrigger"));
  (state.contract?.required || []).filter((item) => item.enabled !== false).forEach((item) => add(item.text, item.promptWeight, "required"));
  (state.contract?.primary || []).filter((item) => item.enabled !== false).forEach((item) => {
    const chance = hashSeed(`${state.seed}:${row.number}:${item.id}`) % 100;
    if (chance < Number(item.usagePercent || 0)) add(item.text, item.promptWeight, "primary");
  });
  (state.contract?.constraints || []).filter((item) => item.enabled !== false).forEach((item) => add(item.text, item.promptWeight, "constraint"));
  entries.push(...categoryPromptEntries(row, state, index));

  const detectedConflicts = removePromptConflicts(entries);
  const conflictResult = state.constraints?.contradictionMode === "warn"
    ? { entries, adjustments: detectedConflicts.adjustments.map((item) => `未解決の矛盾: ${item}`) }
    : detectedConflicts;
  const forbiddenResult = removeByPhraseList(conflictResult.entries, state.phrasePolicy?.forbiddenPositive);
  const adjustments = [...conflictResult.adjustments];
  if (forbiddenResult.removed.length) adjustments.push(`完全禁止語をPositiveから除外: ${forbiddenResult.removed.map((entry) => entry.text).join(" / ")}`);
  const seen = new Set();
  const retained = forbiddenResult.entries.filter(entry=>{
    const key=normalizePhrase(entry.text);
    if(!key || seen.has(key))return false;
    seen.add(key);return true;
  });
  const format=state.format;
  const prose=["英語自然文","英語Markdown","PixAI Tsubaki系"].includes(format) || !format && state.environment?.promptFormat==="natural";
  const weightMode=format==="NovelAI向け"?(state.environment?.weightMode==="novelai4"?"novelai4":"none"):state.environment?.weightMode;
  let prompt=retained.map(entry=>formatWeighted(entry.text,entry.weight,weightMode)).join(", ");
  if(prose || format==="日本語設定一覧"){
    const chunks=[];
    const emitted=new Set();
    for(const entry of retained){
      const choice=index[row.attributes?.[entry.source]];
      if(!choice){chunks.push(entry.text);continue;}
      if(emitted.has(entry.source))continue;
      emitted.add(entry.source);
      const fragments=retained.filter(other=>other.source===entry.source).map(other=>other.text);
      const full=splitPromptText(choice.promptText).join(", ")===fragments.join(", ");
      if(format==="日本語設定一覧")chunks.push(choice.categoryLabel+"："+choice.labelJa);
      else {
        const text=full && choice.natural || fragments.join(", ");
        chunks.push(format==="英語Markdown" || /[.!?]$/.test(text)?text:"Include "+text+".");
      }
    }
    prompt=format==="英語Markdown"?chunks.map(t=>"- "+t).join("\n"):chunks.join(format==="日本語設定一覧"?"\n":" ");
  }
  prompt=[state.rawBase,prompt].filter(Boolean).join("\n");
  const negative = state.environment?.negativeMode === "available"
    ? (state.contract?.negative || []).filter((item) => item.enabled !== false).map((item) => item.text.trim()).filter(Boolean).join(", ")
    : "";
  return {
    prompt,
    negative: state.environment?.negativeMode==="available"?[state.rawNegative,negative].filter(Boolean).join("\n"):"",
    caption: buildCaption(row, state,index),
    adjustments,
    sensitive: state.environment?.sensitiveCheck ? detectSensitive(`${prompt}, ${negative}`) : [],
  };
}

export function aggregate(rows, categories, status = null) {
  const selected = status ? rows.filter((row) => row.status === status) : rows;
  return Object.fromEntries(categories.filter(categoryIsActive).map((category) => [category.id,
    Object.fromEntries(category.choices.map((choice) => [choice.id, selected.filter((row) => (status === "adopted" ? row.actual : row.attributes)?.[category.id] === choice.id).length]))
  ]));
}

export function calculateShortages(rows, categories) {
  const planned = aggregate(rows.filter(row=>!row.supplement), categories);
  const adopted = aggregate(rows, categories, "adopted");
  return categories.filter(categoryIsActive).flatMap((category) => category.choices.filter((choice) => choice.enabled !== false || planned[category.id]?.[choice.id] || adopted[category.id]?.[choice.id]).map((choice) => ({
    categoryId: category.id,
    categoryLabel: category.label,
    choiceId: choice.id,
    choiceLabel: choice.labelJa || choice.promptText,
    planned: planned[category.id]?.[choice.id] || 0,
    adopted: adopted[category.id]?.[choice.id] || 0,
    shortage: Math.max(0, (planned[category.id]?.[choice.id] || 0) - (adopted[category.id]?.[choice.id] || 0)),
  })));
}

export function generateShortfallRows(state) {
  const shortages = calculateShortages(state.plan, state.categories);
  const byCategory = Object.groupBy
    ? Object.groupBy(shortages, (item) => item.categoryId)
    : shortages.reduce((map, item) => ((map[item.categoryId] ||= []).push(item), map), {});
  const count = Math.max(0, ...Object.values(byCategory).map((items) => items.reduce((sum, item) => sum + item.shortage, 0)));
  if (!count) return [];
  const adjusted = state.categories.map(c=>({...c,choices:c.choices.map(x=>{
    const deficit=byCategory[c.id]?.find(item=>item.choiceId===x.id)?.shortage || 0;
    return {...x,targetPercent:deficit,minCount:Math.min(count,Number(x.minCount)||0)};
  })}));
  return generatePlan({categories:adjusted,total:count,seed:state.seed+":shortfall:"+state.plan.length,
    startNumber:Math.max(0,...state.plan.map(r=>r.number))+1,constraints:{...state.constraints,distributionMode:"ratio"},previous:state.plan}).rows.map(r=>({...r,supplement:true}));
}

/** @param {string[] | null} only */
export function replaceRowPreservingDistribution(rows,rowId,categories,seed,constraints={},only=null){
  const source=rows.findIndex(r=>r.id===rowId);
  const editable=r=>r && !r.locked && r.status==="uncreated" && !Object.values(r.actual||{}).some(Boolean);
  if(!editable(rows[source]))return {rows,warning:"未生成でロックされていないカードを選んでください。"};
  const copy=rows.map(r=>({...r,attributes:{...r.attributes}})), index=choiceIndex(categories);
  const random=seededRandom(seed+":"+rowId+":"+JSON.stringify(rows[source].attributes));
  let changed=false;
  for(const c of shuffle(categories.filter(c=>categoryMode(c)==="distributed" && (!only || only.includes(c.id))),random)){
    if(copy[source].locks?.includes(c.id) || !copy[source].attributes[c.id])continue;
    for(const donor of shuffle(copy,random)){
      if(!editable(donor) || !donor.attributes[c.id] || donor.locks?.includes(c.id) || donor.attributes[c.id]===copy[source].attributes[c.id])continue;
      const swap=()=>{[donor.attributes[c.id],copy[source].attributes[c.id]]=[copy[source].attributes[c.id],donor.attributes[c.id]];};
      swap();
      const limit=constraints.maxConsecutive?.[c.id];
      if(compatible(donor.attributes,index,constraints.forbiddenPairs) && compatible(copy[source].attributes,index,constraints.forbiddenPairs)
        && (!limit || !copy.some((r,i)=>i>=limit && copy.slice(i-limit,i).every(p=>p.attributes[c.id]===r.attributes[c.id])))){changed=true;break;}
      swap();
    }
  }
  return {rows:copy,warning:changed?"":"配分とロックを保てる交換相手がありません。"};
}

function labelCounts(state, counts, categoryId, matcher) {
  const category = state.categories.find((item) => item.id === categoryId);
  if (!category) return 0;
  return category.choices.filter((choice) => matcher.test(choice.labelJa || "")).reduce((sum, choice) => sum + (counts[categoryId]?.[choice.id] || 0), 0);
}

export function runDiagnostics(state) {
  const warnings = [];
  const plan = Array.isArray(state.plan) ? state.plan : [];
  const categories = Array.isArray(state.categories) ? state.categories : [];
  const counts = aggregate(plan, categories);
  for (const category of categories.filter((item) => categoryMode(item) === "distributed")) {
    const categoryCounts = counts[category.id] || {};
    const total = Object.values(categoryCounts).reduce((sum, count) => sum + count, 0) || 1;
    const enabled = usableChoices(category);
    for (const choice of enabled) {
      const count = categoryCounts[choice.id] || 0;
      if (plan.length && count === 0) warnings.push({ level: "warning", text: `${category.label}「${choice.labelJa}」が一度も使われていません。` });
      if (count / total > 0.6 && enabled.length > 2) warnings.push({ level: "warning", text: `${category.label}が「${choice.labelJa}」に偏っています（${Math.round(count / total * 100)}%）。` });
    }
    const diversity = Object.values(categoryCounts).filter((count) => count > 0).length;
    if (plan.length && diversity < Math.min(3, enabled.length)) warnings.push({ level: "info", text: `${category.label}の種類が少なめです。固定化を避けるなら候補を増やしてください。` });
  }

  if (state.objective?.primary === "顔LoRA" && plan.length) {
    const total = plan.length;
    const front = labelCounts(state, counts, "faceDirection", /正面/);
    const leftProfile = labelCounts(state, counts, "faceDirection", /左横顔/);
    const rightProfile = labelCounts(state, counts, "faceDirection", /右横顔/);
    const left = labelCounts(state, counts, "faceDirection", /左/);
    const right = labelCounts(state, counts, "faceDirection", /右/);
    const close = labelCounts(state, counts, "distance", /超アップ|顔アップ/);
    if (front / total > 0.5) warnings.push({ level: "warning", text: `正面画像が全体の50％を超えています（${Math.round(front / total * 100)}%）。` });
    if (leftProfile === 0 || rightProfile === 0) warnings.push({ level: "warning", text: "左横顔または右横顔が含まれていません。" });
    if (Math.abs(left - right) > Math.max(2, total * 0.25)) warnings.push({ level: "warning", text: `顔の左右角度に差があります（左${left}件・右${right}件）。` });
    if (close / total > 0.5) warnings.push({ level: "warning", text: "頭と肩より近い構図が多く、顔の占有率が高くなりすぎる可能性があります。" });
    warnings.push({ level: "info", text: "顔角度・構図の診断はプロンプト計画に基づくもので、実際の生成画像を保証するものではありません。" });
  }

  const index=choiceIndex(categories);
  const built = plan.map((row) => buildPrompt(row, state,index));
  const sensitive = built.flatMap((item) => item.sensitive.map((entry) => entry.term));
  if (sensitive.length) warnings.push({ level: "warning", text: `環境依存の注意語を検出しました: ${[...new Set(sensitive)].join(", ")}` });
  const adjustments = built.flatMap((item) => item.adjustments);
  if (adjustments.length) warnings.push({ level: "info", text: `矛盾を自動調整しました: ${[...new Set(adjustments)].slice(0, 4).join(" / ")}` });
  if (!state.rawBase && !(state.contract?.required || []).length) warnings.push({ level: "warning", text: "必須特徴が空です。LoRAに覚えさせたい核を追加してください。" });
  if (state.environment?.negativeMode !== "available" && (state.contract?.negative || []).some((item) => item.enabled !== false)) warnings.push({ level: "info", text: "選択中の環境ではネガティブプロンプトを使用しません。除外項目は生成後に確認してください。" });
  if (!warnings.length) warnings.push({ level: "success", text: "自動診断できる範囲では、大きな偏りや設定矛盾は見つかりませんでした。" });
  return warnings;
}

function mergeChoices(saved = [], defaults = []) {
  const promptKeys = new Set(saved.map((choice) => normalizePhrase(choice.promptText)).filter(Boolean));
  const labelKeys = new Set(saved.map((choice) => normalizePhrase(choice.labelJa)).filter(Boolean));
  return [
    ...saved.map((choice) => ({
      enabled: true,
      targetPercent: 0,
      minCount: 0,
      maxCount: null,
      promptWeight: 1,
      intensityLevel: "standard",
      intensityTags: {},
      notes: "",
      includeInPrompt: true,
      includeInCaption: true,
      learningTarget: false,
      ...choice,
    })),
    ...defaults.filter((choice) => !promptKeys.has(normalizePhrase(choice.promptText)) && !labelKeys.has(normalizePhrase(choice.labelJa))),
  ];
}

export function migrateState(parsed) {
  const defaults = parsed.studio || parsed.schemaVersion===SCHEMA_VERSION ? [] : makeDefaultCategories();
  const savedCategories = Array.isArray(parsed.categories) ? parsed.categories : [];
  const savedById = new Map(savedCategories.map((category) => [category.id, category]));
  const categories = defaults.map((fallback) => {
    const saved = savedById.get(fallback.id);
    if (!saved) return fallback;
    const mode = ["fixed", "distributed", "disabled"].includes(saved.mode) ? saved.mode : saved.enabled === false ? "disabled" : "distributed";
    const choices = mergeChoices(saved.choices, fallback.choices);
    return {
      ...fallback,
      ...saved,
      label: fallback.label,
      detail: fallback.detail,
      choices,
      mode,
      enabled: mode !== "disabled",
      fixedChoiceId: saved.fixedChoiceId || choices.find((choice) => choice.enabled !== false)?.id || "",
    };
  });
  const known = new Set(defaults.map((category) => category.id));
  categories.push(...savedCategories.filter((category) => !known.has(category.id)).map((category) => {
    const mode = categoryMode(category);
    return { ...category, mode, enabled: mode !== "disabled", choices: mergeChoices(category.choices, []) };
  }));

  const objective = {
    primary: OBJECTIVE_MIGRATIONS[parsed.objective?.primary] || parsed.objective?.primary || "顔LoRA",
    secondary: OBJECTIVE_MIGRATIONS[parsed.objective?.secondary] || parsed.objective?.secondary || "",
    count: Number(parsed.objective?.count) || 30,
  };
  const defaultOutputOrder = [...FACE_CATEGORY_ORDER, "bodyDirection", "composition", "posture", "skinTone", "ageImpression", "hands", "lightDirection", "textureIntensity"];
  return {
    ...parsed,
    schemaVersion: SCHEMA_VERSION,
    activeStep: Math.max(1, Math.min(8, Number(parsed.activeStep) || 1)),
    objective,
    faceLoraType: parsed.faceLoraType || "general",
    categories,
    outputOrder: [...new Set([...(parsed.outputOrder || []), ...defaultOutputOrder])],
    contract: {
      required: [],
      primary: [],
      negative: [],
      constraints: [],
      review: [],
      ...(parsed.contract || {}),
    },
    constraints: {
      distributionMode: "ratio",
      forbiddenPairs: [],
      maxConsecutive: {},
      uniqueGroups: [],
      contradictionMode: "auto",
      ...(parsed.constraints || {}),
    },
    phrasePolicy: {
      sourceTriggerWords: "",
      captionExclusions: "",
      forbiddenPositive: "",
      learningTargetMemo: "",
      ...(parsed.phrasePolicy || {}),
    },
    captionSettings: {
      enabled: false,
      triggerWord: "",
      includeCategoryIds: ["hairColor", "hairLength", "hairStyle", "eyeColor", "outfit", "distance", "expression", "background"],
      ...(parsed.captionSettings || {}),
    },
    faceSettings: {
      aspectRatio: "2:3",
      faceShapeAssist: "指定しない",
      neckShoulderAssist: "指定しない",
      ...(parsed.faceSettings || {}),
    },
    plan: Array.isArray(parsed.plan) ? parsed.plan.map((row) => ({ adjustmentLog: [], ...row })) : [],
    warnings: Array.isArray(parsed.warnings) ? parsed.warnings : [],
    diagnostics: Array.isArray(parsed.diagnostics) ? parsed.diagnostics : [],
  };
}

export function serializeState(state) {
  return JSON.stringify({ ...state, schemaVersion:SCHEMA_VERSION, updatedAt: new Date().toISOString(), diagnostics:[] });
}

export function parseState(json) {
  let parsed;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error("JSONの形式が正しくありません。ファイル内容を確認してください。");
  }
  if (!parsed || typeof parsed !== "object" || !parsed.schemaVersion || !Array.isArray(parsed.categories)) {
    throw new Error("LoRA学習プロンプト工房の保存データとして必要な項目がありません。");
  }
  const shapes = parsed.categories.every(c=>c && typeof c.id==="string" && typeof c.label==="string" && Array.isArray(c.choices) && c.choices.every(x=>x && typeof x.id==="string" && typeof x.promptText==="string"));
  if(!shapes || parsed.plan && (!Array.isArray(parsed.plan) || parsed.plan.some(r=>!r || typeof r.attributes!=="object" || !r.attributes)))throw new Error("JSONの属性または画像カードが破損しています。");
  if(Number(String(parsed.schemaVersion).split(".")[0])>1)throw new Error("このJSONは新しいバージョンの工房で作成されています。");
  const isObject=x=>x && typeof x==="object" && !Array.isArray(x);
  const arrayOf=(value,predicate)=>value===undefined || Array.isArray(value) && value.every(predicate);
  const strings=v=>typeof v==="string";
  const contractOK=["required","primary","negative","constraints"].every(k=>arrayOf(parsed.contract?.[k],x=>isObject(x) && strings(x.text)));
  const rowsOK=arrayOf(parsed.plan,r=>isObject(r) && isObject(r.attributes) && Object.values(r.attributes).every(strings)
    && (r.actual===undefined || isObject(r.actual) && Object.values(r.actual).every(strings)) && arrayOf(r.rejectionReasons,strings) && arrayOf(r.locks,strings));
  const settingsOK=arrayOf(parsed.constraints?.forbiddenPairs,x=>isObject(x) && strings(x.a) && strings(x.b)) && arrayOf(parsed.outputOrder,strings)
    && arrayOf(parsed.captionSettings?.includeCategoryIds,strings) && arrayOf(parsed.lab?.runs,x=>isObject(x) && strings(x.axis) && strings(x.prompt) && isObject(x.ratings))
    && Object.values(parsed.record||{}).every(v=>typeof v==="string" || typeof v==="number");
  if(!contractOK || !rowsOK || !settingsOK || parsed.seed!==undefined && !strings(parsed.seed))throw new Error("JSONの学習条件・制作記録・検証結果を読み込めません。");
  if(parsed.studio && (!parsed.environment || !parsed.contract || !Array.isArray(parsed.lab?.runs??[])))throw new Error("プロジェクトの必須設定が不足しています。");
  return migrateState(parsed);
}

const PRESET_FIELDS = [
  "creator","creatorCustom","destination","destinationCustom","format","profile","rawBase","rawNegative","worldMode","hairPreset",
  "environment",
  "objective",
  "faceLoraType",
  "contract",
  "categories",
  "constraints",
  "seed",
  "outputOrder",
  "phrasePolicy",
  "captionSettings",
  "faceSettings",
];

export function createUserPreset(state, name, id = makeId("preset")) {
  const settings = Object.fromEntries(PRESET_FIELDS.map((key) => [key, structuredClone(state[key])]));
  return {
    id,
    name: String(name || "名称未設定プリセット").trim() || "名称未設定プリセット",
    schemaVersion: SCHEMA_VERSION,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    settings,
  };
}

export function applyUserPreset(state, preset) {
  if (!preset?.settings) throw new Error("プリセットの設定データがありません。");
  return migrateState({
    ...state,
    ...structuredClone(preset.settings),
    schemaVersion: SCHEMA_VERSION,
    plan: [],
    warnings: [],
    updatedAt: new Date().toISOString(),
  });
}

export function serializeUserPresets(presets) {
  return JSON.stringify({ schemaVersion: SCHEMA_VERSION, kind: "lora-workshop-user-presets", presets }, null, 2);
}

export function parseUserPresets(json) {
  let parsed;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error("プリセットJSONの形式が正しくありません。");
  }
  if (!parsed || parsed.kind !== "lora-workshop-user-presets" || !Array.isArray(parsed.presets)) {
    throw new Error("LoRA学習プロンプト工房のプリセットJSONではありません。");
  }
  return parsed.presets.filter((preset) => preset?.id && preset?.settings).map((preset) => ({ ...preset, schemaVersion: SCHEMA_VERSION }));
}

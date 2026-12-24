"use strict";
// 모델 / 추론 강도 선택기. docs/models.js 와 MafiaReplayAI_Chrome/models.js 는 같은 파일이다.

const RECOMMENDED_MODELS = [
  ["google/gemma-4-31b-it:free", "Gemma 4 31B (권장, 무료)"],
  ["google/gemma-4-31b-it", "Gemma 4 31B (권장)"],
];
// 목록 조회 실패 시 사용 (2026-12-24 OpenRouter 주간 인기순)
const FALLBACK_TOP = [
  ["deepseek/deepseek-v4.1-flash-1214", "DeepSeek: DeepSeek V4.1 Flash 1214"],
  ["openai/gpt-6-luna", "OpenAI: GPT-6 Luna"],
  ["anthropic/claude-opus-5.5", "Anthropic: Claude Opus 5.5"],
  ["z-ai/glm-5.3-flash", "Z.ai: GLM 5.3 Flash"],
  ["tencent/hy4-flash", "Tencent: Hy4 flash"],
  ["meta/muse-ember-1.1", "Meta: Muse Ember 1.1"],
  ["moonshotai/kimi-k3.1-pro", "MoonshotAI: Kimi K3.1 Pro"],
  ["upstage/solar-mini-4-5", "Upstage: Solar Mini 4.5"],
  ["anthropic/claude-haiku-5.5", "Anthropic: Claude Haiku 5.5"],
  ["google/gemini-4-neon", "Google: Gemini 4 Neon"],
];
const CUSTOM_MODEL = "__custom__";
const TOP_COUNT = 20;
const FREE_COUNT = 5;

function createModelPicker({ select, custom, effort }) {
  let models = new Map();

  function fill(top, free) {
    const current = getModel();
    const wasCustom = select.value === CUSTOM_MODEL;
    select.replaceChildren();
    for (const [label, list] of [["추천", RECOMMENDED_MODELS], ["OpenRouter 주간 인기순", top], ["무료 인기순", free]]) {
      if (!list.length) continue;
      const group = document.createElement("optgroup");
      group.label = label;
      for (const [id, name] of list) group.append(new Option(name, id));
      select.append(group);
    }
    select.append(new Option("직접 입력…", CUSTOM_MODEL));
    if (wasCustom) select.value = CUSTOM_MODEL;
    else if (current) setModel(current);
    refresh();
  }

  function getModel() {
    return select.value === CUSTOM_MODEL ? custom.value.trim() : select.value;
  }

  // 목록에 없는 모델은 직접 입력으로 표시한다.
  function setModel(id) {
    const listed = [...select.options].some((o) => o.value === id);
    select.value = listed ? id : CUSTOM_MODEL;
    if (!listed) custom.value = id;
    refresh();
  }

  // ":online" 같은 변형 접미사는 원본 모델 정보로 판단한다.
  const findInfo = (id) => models.get(id) ?? models.get(id.replace(/:[^:/]+$/, ""));

  function refresh() {
    custom.hidden = select.value !== CUSTOM_MODEL;
    const info = findInfo(getModel());
    for (const opt of effort.options) {
      if (!opt.value) continue; // "모델 기본값"은 항상 가능
      let ok = true;
      if (info) {
        const r = info.reasoning;
        ok = !!r && (!r.supported_efforts || r.supported_efforts.includes(opt.value));
        if (r?.mandatory && opt.value === "none") ok = false;
      }
      opt.disabled = opt.hidden = !ok;
    }
    if (effort.selectedOptions[0]?.disabled) effort.value = "";
  }

  const price = (v) => `$${+(Number(v) * 1e6).toFixed(2)}`;
  const label = (m) => (m.id.endsWith(":free") ? m.name : `${m.name} (${price(m.pricing.prompt)} / ${price(m.pricing.completion)})`);

  async function load() {
    try {
      const res = await fetch("https://openrouter.ai/api/v1/models?sort=top-weekly");
      if (!res.ok) return;
      const { data } = await res.json();
      models = new Map(data.map((m) => [m.id, m]));
      const recommended = new Set(RECOMMENDED_MODELS.map(([id]) => id));
      // 분석에 맞지 않는 모델 제외: 텍스트 외 출력, 가변 가격 라우터, 도구 호출/검열 전용
      const usable = data.filter((m) =>
        !recommended.has(m.id) && Number(m.pricing?.prompt) >= 0 &&
        (m.architecture?.output_modalities ?? ["text"]).join() === "text" && !/toolcall|guard|safety/i.test(m.id));
      const pick = (free, n) => usable.filter((m) => m.id.endsWith(":free") === free).slice(0, n).map((m) => [m.id, label(m)]);
      fill(pick(false, TOP_COUNT), pick(true, FREE_COUNT));
    } catch {} // 실패 시 기본 목록 유지
  }

  // 오류 메시지(저장 불가) 반환, 문제 없으면 null
  function validate() {
    return /^[^\s/]+\/[^\s/]+$/.test(getModel()) ? null : "모델 ID는 '제공사/모델명' 형식으로 입력해 주세요.";
  }
  const isUnknown = () => models.size > 0 && !findInfo(getModel());

  select.addEventListener("change", () => {
    refresh();
    if (select.value === CUSTOM_MODEL) custom.focus();
  });
  custom.addEventListener("input", refresh);
  fill(FALLBACK_TOP, []);
  const ready = load();

  return { getModel, setModel, refresh, validate, isUnknown, ready };
}

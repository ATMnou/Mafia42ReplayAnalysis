"use strict";
// 마피아42 리플레이 분석기 (웹 버전) — Chrome 확장 background.js 로직을 브라우저용으로 이식

const AWS_ENDPOINTS = {
  kr: (id) => `https://o2zj8uijbj.execute-api.ap-northeast-2.amazonaws.com/GetMafiaChat?id=${id}&lang=kr`,
  en: (id) => `https://lwlexm3imq2lvqcst4kjr6322u0acknn.lambda-url.us-east-1.on.aws/?id=${id}&lang=en`,
  ar: (id) => `https://tmypkh5un3yriyvto7qrbenl7a0jvyje.lambda-url.me-south-1.on.aws/?id=${id}&lang=ar`,
  jp: (id) => `https://uqnenskmsmv4hl3fivzxnqe4ay0fyuke.lambda-url.ap-northeast-1.on.aws/?id=${id}&lang=jp`,
  tw: (id) => `https://aqxjqczzmryk225l25muuwfjai0dkfdq.lambda-url.ap-southeast-1.on.aws/?id=${id}&lang=tw`,
};
const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const PUBLIC_PROXY = (u) => `https://corsproxy.io/?url=${encodeURIComponent(u)}`;

const JOB_LABELS = {
  citizen: "시민", mafia: "마피아", spy: "스파이", beastman: "짐승인간", madam: "마담", thief: "도둑",
  witch: "마녀", scientist: "과학자", swindler: "사기꾼", hitman: "청부업자", godfather: "대부", villain: "악인",
  police: "경찰", vigilante: "자경단원", agent: "요원", inspector: "형사", doctor: "의사", soldier: "군인",
  politician: "정치인", shaman: "영매", couple: "연인", gangster: "건달", reporter: "기자", detective: "사립탐정",
  ghoul: "도굴꾼", terrorist: "테러리스트", terrorlist: "테러리스트", priest: "성직자", prophet: "예언자",
  judge: "판사", nurse: "간호사", magician: "마술사", hacker: "해커", mentalist: "심리학자", mercenary: "용병",
  administrator: "공무원", cabal: "비밀결사", paparazzi: "파파라치", hypnotist: "최면술사",
  fortuneteller: "점쟁이", stenographer: "속기사", cultleader: "교주", fanatic: "광신도",
};

const $ = (id) => document.getElementById(id);
const store = {
  get(k, d = "") { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const norm = (t) => String(t ?? "").replace(/\s+/g, " ").trim();

function parseReplayUrl(url) {
  let u;
  try { u = new URL(url.trim()); } catch { throw new Error("올바른 URL이 아닙니다."); }
  const p = u.pathname.split("/").filter(Boolean);
  if (p.length < 3 || p[0] !== "history") throw new Error("올바른 마피아42 리플레이 URL이 아닙니다.");
  if (!AWS_ENDPOINTS[p[1]]) throw new Error(`지원하지 않는 언어팩입니다: ${p[1]}`);
  return { lang: p[1], roomId: p[2] };
}

async function tryFetch(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  if (!text.includes("user-table") && !text.includes("section")) throw new Error("리플레이 데이터가 아닌 응답");
  return text;
}

async function fetchReplayHtml(lang, roomId) {
  const target = AWS_ENDPOINTS[lang](roomId);
  const custom = store.get("m42_proxy").trim();
  const attempts = [() => tryFetch(target)];
  if (custom) attempts.push(() => tryFetch(custom + encodeURIComponent(target)));
  attempts.push(() => tryFetch(PUBLIC_PROXY(target)));
  for (const a of attempts) {
    try { return await a(); } catch {}
  }
  const e = new Error("리플레이를 가져오지 못했습니다. 브라우저 CORS 제한 때문일 수 있습니다. 아래 '리플레이 HTML 직접 붙여넣기'를 사용하거나 프록시 URL을 설정하세요.");
  e.needManual = true;
  throw e;
}

function detectChannel(classList) {
  const c = [...classList].map((x) => x.toUpperCase());
  if (c.some((x) => x.includes("MEGAPHONE"))) return "MEGAPHONE";
  return c.find((x) => x.endsWith("CHAT") && x !== "CHAT-BUBBLE") ?? "CHAT";
}
const extractJob = (src) => {
  const m = String(src ?? "").match(/jobthumb_([^./?]+)\.(?:png|jpg|jpeg|webp|gif|svg)/i);
  return m ? m[1].toLowerCase() : null;
};

function parseReplayHtml(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const winningTeam = norm(doc.querySelector(".team-container.display-flex.center.game-end-type")?.textContent) || null;
  const users = [];
  doc.querySelectorAll("#user-table .item").forEach((item, i) => {
    users.push({
      number: i + 1,
      nickname: norm(item.querySelector(".nick-name")?.textContent) || null,
      job: extractJob(item.querySelector("img.job-icon-img")?.getAttribute("src")),
    });
  });
  const section = doc.querySelector("section.table");
  if (!section) throw new Error("리플레이 데이터를 찾을 수 없습니다.");
  const logs = [];
  for (const el of section.children) {
    if (el.classList.contains("system")) {
      const message = norm(el.querySelector("b")?.textContent || el.textContent);
      if (message) logs.push({ type: "system", message });
    } else if (el.classList.contains("chat-data-container")) {
      const nickname = norm(el.querySelector(".nick-name")?.textContent) || null;
      el.querySelectorAll(".chat-bubble").forEach((b) => {
        const message = norm(b.textContent);
        if (message) logs.push({ type: "chat", channel: detectChannel(b.classList), nickname, message });
      });
    }
  }
  return { winningTeam, users, logs, cultMode: users.some((u) => u.job === "cultleader") };
}

function serializeLogs({ winningTeam, users, logs }) {
  let t = winningTeam ? `[WINNING_TEAM] ${winningTeam}\n\n` : "";
  for (const e of logs) t += e.type === "system" ? `[SYSTEM] ${e.message}\n` : `[${e.channel}] [${e.nickname}]: ${e.message}\n`;
  if (users.length) {
    t += "\n[USER_TABLE]\n";
    for (const u of users) t += `#${u.number} [${u.nickname}] job=${u.job ?? "unknown"}\n`;
  }
  return t;
}

async function loadContext(cult) {
  const f = cult ? "assets/context_cult.txt" : "assets/context.txt";
  const r = await fetch(f);
  if (!r.ok) throw new Error(`컨텍스트 파일 로드 실패: ${f}`);
  return r.text();
}

async function analyzeWithAI(logText, ctx, key, model, effort) {
  const res = await fetch(OPENROUTER_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}`, "X-Title": "Mafia42 Replay Analyzer (Web)" },
    body: JSON.stringify({
      model,
      messages: [{
        role: "user",
        content: `You are an expert analyst for Mafia game replays. Analyze the provided chat logs and user information from a Mafia game replay. Identify key events, player interactions, and potential strategies used by the players. Summarize the overall flow of the game, including any notable moments or turning points. Provide insights into player behavior and possible motivations based on the chat content and user data. Keep your analysis concise, factual, and focused on the gameplay aspects without speculation. Output a well-structured summary that captures the essence of the game replay.
Here is the context of the game:\n\n${ctx}
Here are the chat logs and user information:\n\n${logText}
Respond in Korean. Do not include any meta phrases or speculative language.`,
      }],
      temperature: 0.3,
      ...(effort ? { reasoning: { effort } } : {}),
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    if (res.status === 401) throw new Error("API 키가 유효하지 않습니다.");
    if (res.status === 429) throw new Error("API 요청 한도를 초과했습니다. 잠시 후 다시 시도해 주세요.");
    throw new Error(`AI API 오류: HTTP ${res.status} — ${body.slice(0, 120)}`);
  }
  const text = (await res.json()).choices?.[0]?.message?.content;
  if (!text) throw new Error("AI 응답이 비어 있습니다.");
  return text;
}

// ── UI ───────────────────────────────────────
const STEPS = ["게임 로그 수집 중", "HTML 파싱 중", "AI 분석 요청 중", "결과 처리 중"];
function renderSteps(active) {
  $("status").innerHTML = `<div class="steps">${STEPS.map((s, i) =>
    `<div class="step ${i < active ? "done" : i === active ? "active" : ""}"><i></i>${s}</div>`).join("")}</div>`;
}
function renderError(msg, manual) {
  $("status").innerHTML = `<div class="error"><b>오류 발생</b><br>${esc(msg)}</div>`;
  if (manual) $("manual").open = true;
}
function renderResult({ users, winningTeam, analysisText }) {
  const winCls = !winningTeam ? "other" : /마피아|mafia/i.test(winningTeam) ? "mafia" : /시민|citizen/i.test(winningTeam) ? "citizen" : "other";
  const jobCls = (j) => "m42-job-" + (j ? j.replace(/[^a-z0-9_-]/g, "") : "unknown");
  $("status").innerHTML = `
    ${winningTeam ? `<div class="winner ${winCls}">🏆 ${esc(winningTeam)}</div>` : ""}
    ${users.length ? `<h3>참가자</h3><table><thead><tr><th>#</th><th>닉네임</th><th>직업</th></tr></thead><tbody>${users.map((u) =>
      `<tr><td>${u.number}</td><td>${esc(u.nickname ?? "—")}</td><td><span class="pill ${jobCls(u.job)}">${esc(JOB_LABELS[u.job] ?? u.job ?? "알수없음")}</span></td></tr>`).join("")}</tbody></table>` : ""}
    <h3>AI 분석</h3><div class="analysis">${esc(analysisText)}</div>`;
}

async function run(fromHtml) {
  const key = store.get("m42_key").trim();
  if (!key) { renderError("OpenRouter API 키를 먼저 설정해 주세요."); $("settings").open = true; return; }
  const model = store.get("m42_model") || $("model").value;
  $("go").disabled = $("goManual").disabled = true;
  try {
    let html;
    renderSteps(0);
    if (fromHtml) html = fromHtml;
    else {
      const { lang, roomId } = parseReplayUrl($("url").value);
      html = await fetchReplayHtml(lang, roomId);
    }
    renderSteps(1);
    const parsed = parseReplayHtml(html);
    renderSteps(2);
    const text = await analyzeWithAI(serializeLogs(parsed), await loadContext(parsed.cultMode), key, model, store.get("m42_effort"));
    renderSteps(3);
    renderResult({ ...parsed, analysisText: text });
  } catch (e) {
    renderError(e.message, e.needManual);
  } finally {
    $("go").disabled = $("goManual").disabled = false;
  }
}

// 모델별 지원 추론 강도 (OpenRouter 모델 목록 기준). 조회 실패 시 모든 값을 허용한다.
const modelsPromise = fetch("https://openrouter.ai/api/v1/models")
  .then((r) => (r.ok ? r.json() : null))
  .then((j) => new Map((j?.data ?? []).map((m) => [m.id, m])))
  .catch(() => new Map());

async function refreshEffortOptions() {
  const models = await modelsPromise;
  const info = models.get($("model").value);
  for (const opt of $("effort").options) {
    if (!opt.value) continue; // "모델 기본값"은 항상 가능
    let ok = true;
    if (info) {
      const r = info.reasoning;
      ok = !!r && (!r.supported_efforts || r.supported_efforts.includes(opt.value));
      if (r?.mandatory && opt.value === "none") ok = false;
    }
    opt.disabled = opt.hidden = !ok;
  }
  if ($("effort").selectedOptions[0]?.disabled) $("effort").value = "";
}

function init() {
  $("key").value = store.get("m42_key");
  $("proxy").value = store.get("m42_proxy");
  const m = store.get("m42_model");
  if (m) $("model").value = m;
  $("effort").value = store.get("m42_effort");
  $("model").addEventListener("change", refreshEffortOptions);
  refreshEffortOptions();
  $("saveSettings").onclick = () => {
    const k = $("key").value.trim();
    if (k && !k.startsWith("sk-or-")) { $("saved").textContent = "올바른 OpenRouter 키 형식이 아닙니다."; return; }
    if (k) store.set("m42_key", k); else store.del("m42_key");
    store.set("m42_model", $("model").value);
    store.set("m42_effort", $("effort").value);
    const p = $("proxy").value.trim();
    if (p) store.set("m42_proxy", p); else store.del("m42_proxy");
    $("saved").textContent = "저장되었습니다. (이 브라우저에만 저장)";
  };
  $("clearKey").onclick = () => { store.del("m42_key"); $("key").value = ""; $("saved").textContent = "API 키가 삭제되었습니다."; };
  $("go").onclick = () => run();
  $("url").addEventListener("keydown", (e) => { if (e.key === "Enter") run(); });
  $("goManual").onclick = () => {
    const h = $("html").value.trim();
    if (!h) { renderError("HTML을 붙여넣어 주세요."); return; }
    run(h);
  };
  const q = new URLSearchParams(location.search).get("url");
  if (q) $("url").value = q;
}
init();

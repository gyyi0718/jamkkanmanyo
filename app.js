// 잠깐만요 화면 동작. 문자·사진은 이 기기 밖으로 보내지 않습니다.
import * as T from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js";
import { ruleScan, loadEmbedder, aiScan, judge } from "./engine.js";
import { SCAM_TYPES } from "./bank.js";
import { GUIDE } from "./guide.js";

T.env.allowLocalModels = false;
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const KEY = "jamkkanmanyo.v1";
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

let ST = { family: { name: "", phone: "" }, big: false };
try {
  const d = JSON.parse(localStorage.getItem(KEY));
  if (d && typeof d === "object") {
    ST.family.name = typeof d.family?.name === "string" ? d.family.name : "";
    ST.family.phone = typeof d.family?.phone === "string" ? d.family.phone : "";
    ST.big = d.big === true;
  }
} catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(ST)); return true; } catch { toast("저장하지 못했어요"); return false; } };
function toast(msg) {
  const t = document.createElement("div");
  t.className = "toast"; t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2600);
}

// ---------- 탭 ----------
function showTab(id) {
  $$(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === id));
  $$(".panel").forEach((p) => p.classList.toggle("on", p.id === id));
  window.scrollTo({ top: 0 });
}
$$(".tabs button").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));
$$("[data-goto]").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.goto)));

// ---------- 글씨 크게 ----------
function applyBig() { document.body.classList.toggle("big", ST.big); $("#bigText").textContent = ST.big ? "가 보통 글씨" : "가 글씨 크게"; }
$("#bigText").addEventListener("click", () => { ST.big = !ST.big; save(); applyBig(); });
applyBig();

// ---------- 예시 (가상의 문자) ----------
const EXAMPLES = {
  delivery: "[국외발신] 고객님 택배가 주소 불명으로 보관 중입니다. 오늘까지 주소를 수정하지 않으면 반송됩니다 https://bit.ly/dlv-kr0",
  family: "엄마 나야 폰 액정 나가서 수리 맡겼어 ㅠ 이 번호로 문자해줘. 급하게 결제할 게 있는데 엄마 카드 앞뒤 사진이랑 비밀번호 좀 보내줄 수 있어?",
  event: "[부고] 고 박○○님께서 별세하셨기에 삼가 알려드립니다. 장례식장 위치 안내 me2.kr/bugo1",
  gov: "[Web발신] 2026년 겨울철 난방비 긴급지원금 지급 대상자입니다. 기한 내 미신청 시 소멸됩니다. 신청하기 han.gl/heat26",
  normal: "어머니, 이번 토요일 점심에 애들 데리고 갈게요. 김치찌개 해 주세요. 큰아들",
};
$$("[data-ex]").forEach((b) => b.addEventListener("click", () => { $("#msg").value = EXAMPLES[b.dataset.ex]; run(); }));

// ---------- 캡처 사진 → 글자 (Tesseract, 기기 안에서) ----------
let ocrWorkerP = null, ocrId = 0;
document.querySelectorAll("[data-shot]").forEach((b) => b.addEventListener("click", async () => ocr(await (await fetch(b.dataset.shot)).blob())));
$("#shot").addEventListener("change", (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  if (f) ocr(f);
});
async function ocr(f) {
  const my = ++ocrId;
  const st = $("#ocrStatus");
  try {
    st.textContent = "글자 읽기 준비 중… (처음 한 번 한국어 글자 자료를 내려받아요)";
    ocrWorkerP ??= Tesseract.createWorker(["kor", "eng"], 1, {
      logger: (m) => { if (m.status === "recognizing text") st.textContent = `글자 읽는 중… ${Math.round(m.progress * 100)}%`; },
    }).catch((e) => { ocrWorkerP = null; throw e; });
    const worker = await ocrWorkerP;
    const url = URL.createObjectURL(f);
    let data;
    try { ({ data } = await worker.recognize(url)); } finally { URL.revokeObjectURL(url); }
    if (my !== ocrId) return; // 그사이 다른 사진을 넣었으면 버림
    const text = data.text.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    $("#msg").value = text;
    st.textContent = text ? "읽은 글자를 확인하고, 틀린 곳이 있으면 고친 뒤 확인하기를 누르세요." : "글자를 찾지 못했어요. 문자 부분이 잘 보이게 다시 캡처해 주세요.";
    if (text) run();
  } catch (err) {
    if (my !== ocrId) return;
    console.error(err);
    st.textContent = "글자를 읽지 못했어요. 문자를 길게 눌러 복사해 붙여넣어 주세요.";
  }
}

// ---------- 판별 ----------
let embP = null;
const getEmb = () => (embP ??= loadEmbedder(T, (r) => setAI(`AI 준비 중… ${Math.round(r * 100)}% (처음 한 번만)`)).catch((e) => { embP = null; throw e; }));
function setAI(html) { $("#aiBox").innerHTML = html; }

let runId = 0, last = null;
async function run() {
  const text = $("#msg").value.trim();
  if (!text) { toast("문자 내용을 넣어 주세요"); return; }
  const my = ++runId;
  const hits = ruleScan(text);
  setAI("🤖 AI 의미 비교 중…");
  // 규칙 결과는 바로 보여 주고, AI 결과가 오면 다시 그림
  render(text, hits, null, judge(hits, null), true);
  try {
    const E = await getEmb();
    if (my !== runId) return;
    const ai = await aiScan(E, text);
    if (my !== runId) return;
    render(text, hits, ai, judge(hits, ai), false);
  } catch (e) {
    console.error(e);
    if (my !== runId) return;
    render(text, hits, null, judge(hits, null), false);
    setAI("AI 비교를 하지 못했어요(인터넷 연결 확인). 위 결과는 위험 신호 문구만 보고 판단한 거예요.");
  }
}
$("#go").addEventListener("click", run);

const VERDICT = {
  danger: ["🚨 사기일 가능성이 높아요", "누르지 말고, 보내지 말고, 가족에게 먼저 물어보세요."],
  caution: ["⚠️ 조심하세요", "위험 신호가 있어요. 보낸 사람에게 원래 알던 번호로 직접 확인하세요."],
  ok: ["✅ 뚜렷한 위험 신호는 못 찾았어요", "그래도 돈·개인정보를 달라고 하면 꼭 직접 확인하세요."],
};

function highlight(text, hits) {
  const ranges = hits.flatMap((h) => h.found.map((f) => [f.start, f.end])).sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const r of ranges) {
    const l = merged[merged.length - 1];
    if (l && r[0] <= l[1]) l[1] = Math.max(l[1], r[1]); else merged.push([...r]);
  }
  let out = "", p = 0;
  for (const [s, e] of merged) { out += esc(text.slice(p, s)) + "<mark>" + esc(text.slice(s, e)) + "</mark>"; p = e; }
  return out + esc(text.slice(p));
}

function render(text, hits, ai, j, pending) {
  $("#result").hidden = false;
  const [t1, t2] = VERDICT[j.level];
  const v = $("#verdict");
  v.className = "verdict " + j.level;
  v.innerHTML = `${t1}<small>${t2}${pending ? " (AI 확인 중…)" : ""}</small>`;
  $("#dontBox").hidden = j.level !== "danger";
  $("#reasons").innerHTML = hits.length
    ? hits.map((h) => `<li><b>• ${esc(h.ko)}</b><span>${esc(h.tip)}</span></li>`).join("")
    : `<li><span>위험 신호 문구는 찾지 못했어요.</span></li>`;
  if (ai) {
    const pct = Math.round(ai.scamShare * 100);
    const T_ = j.type && SCAM_TYPES[j.type];
    setAI(T_
      ? `🤖 <b>AI 의미 비교:</b> 이 문자는 <b>'${esc(T_.ko)}'</b> 사기 문자와 뜻이 비슷해요. (가장 비슷한 예시 5개 중 사기 예시 비중 ${pct}%)<br>${esc(T_.why)}`
      : `🤖 <b>AI 의미 비교:</b> 사기 유형 예시보다 평범한 안내·가족 문자와 더 비슷해요. (가장 비슷한 예시 5개 중 사기 예시 비중 ${pct}%)`);
  }
  $("#hl").innerHTML = highlight(text, hits);
  last = { text, hits, ai, j };
  if (!pending) $("#result").scrollIntoView({ behavior: "smooth", block: "start" });
}

function summary() {
  if (!last) return "";
  const [t1] = VERDICT[last.j.level];
  const T_ = last.j.type && SCAM_TYPES[last.j.type];
  const reasons = last.hits.map((h) => "- " + h.ko).join("\n");
  return `${t1.replace(/^\S+\s/, "")}${T_ ? ` (${T_.ko} 의심)` : ""}\n${reasons}`;
}

$("#speak").addEventListener("click", () => {
  if (!last || !("speechSynthesis" in window)) { toast("이 기기는 읽어 주기를 지원하지 않아요"); return; }
  speechSynthesis.cancel();
  const [t1, t2] = VERDICT[last.j.level];
  const parts = [t1.replace(/^\S+\s/, ""), t2, ...last.hits.map((h) => h.ko)];
  if (last.j.level === "danger") parts.push("링크를 누르지 말고, 답장하지 말고, 돈이나 인증번호를 보내지 마세요.");
  const u = new SpeechSynthesisUtterance(parts.join(". "));
  u.lang = "ko-KR"; u.rate = 0.9;
  speechSynthesis.speak(u);
});

$("#askFamily").addEventListener("click", async () => {
  if (!last) return;
  const body = `[잠깐만요] 이런 문자가 왔는데 사기 같아? 전화 좀 줘.\n\n받은 문자:\n${Array.from(last.text).slice(0, 500).join("")}\n\nAI 판단: ${summary()}`;
  const ph = ST.family.phone.replace(/[^\d+]/g, "");
  if (ph) {
    // 안드로이드·아이폰 모두 동작하도록 ?body= 와 &body= 중 기기에 맞게
    const sep = /iPhone|iPad|iPod/.test(navigator.userAgent) ? "&" : "?";
    location.href = `sms:${ph}${sep}body=${encodeURIComponent(body)}`;
  } else if (navigator.share) {
    try { await navigator.share({ text: body }); } catch {}
  } else {
    try { await navigator.clipboard.writeText(body); toast("복사했어요. 가족에게 붙여넣어 보내세요"); }
    catch { toast("'가족 연결' 탭에서 가족 번호를 먼저 저장해 주세요"); }
  }
});

// ---------- 이미 눌렀어요 ----------
$$("[data-stage]").forEach((b) => b.addEventListener("click", () => {
  $$("[data-stage]").forEach((x) => x.classList.toggle("on", x === b));
  const g = GUIDE[b.dataset.stage];
  $("#stageCard").hidden = false;
  $("#stageTitle").textContent = g.title;
  $("#stageSteps").innerHTML = g.steps.map((s) => `<li>${s.html}</li>`).join("");
  $("#stageSrc").textContent = "출처: " + g.src;
  $("#stageCard").scrollIntoView({ behavior: "smooth", block: "start" });
}));

// ---------- 가족 연결 ----------
const ff = $("#ff");
ff.name.value = ST.family.name; ff.phone.value = ST.family.phone;
$("#ffsave").addEventListener("click", () => {
  ST.family = { name: ff.name.value.trim(), phone: ff.phone.value.trim() };
  if (save()) toast("가족 연락처를 저장했어요");
});

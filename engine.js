// 잠깐만요 판별 엔진: ① 규칙(위험 신호 문구·링크) ② AI 문장 임베딩으로 사기 유형 예시와 의미 비교
// 브라우저와 Node 양쪽에서 씁니다 (transformers 모듈 T를 인자로 받음).
import { SCAM_TYPES, NORMAL_EX } from "./bank.js";

export const EMB_MODEL = "Xenova/multilingual-e5-small"; // 시험 문자 22개 비교에서 paraphrase-MiniLM(16/22)보다 정확(19/22)
const PRE = "query: ";

// 위험 신호. w: 점수, re: 찾을 문구
export const SIGNALS = [
  { id: "link", ko: "인터넷 주소(링크)가 있어요", tip: "모르는 링크는 누르지 마세요. 진짜 기관도 링크 대신 공식 앱·대표번호로 확인하라고 해요.", w: 3,
    re: /(https?:\/\/[^\s가-힣]+|www\.[^\s가-힣]+|\b(?:[a-z0-9-]+\.)+(?:com|net|org|kr|co|me|ly|gl|cc|xyz|top|site|shop|info|link|io|app|la|to|gd|at|us|biz|club|online|vip|live|cn|ru|jp)(?![a-z0-9-])(?:\/[^\s가-힣]*)?)/gi },
  { id: "short", ko: "주소를 줄여 숨긴 링크예요", tip: "줄인 주소는 어디로 가는지 알 수 없어 사기에 자주 쓰여요.", w: 2,
    re: /\b(?:bit\.ly|me2\.kr|han\.gl|vo\.la|t\.ly|tinyurl\.com|url\.kr|buly\.kr|c11\.kr|is\.gd|goo\.gl|shorturl\.at|zrr\.kr|abit\.ly)(?![a-z0-9.-])[^\s가-힣]*/gi },
  { id: "apk", ko: "앱을 따로 깔라고 해요", tip: "문자로 받은 앱(APK)·원격 앱을 깔면 휴대폰이 남에게 넘어갈 수 있어요.", w: 4,
    re: /(\.apk\b|앱\s*(?:을|를)?\s*(?:설치|다운|깔)|설치\s*(?:해|하세요|바랍니다)|원격\s*(?:지원|제어|앱)|팀뷰어|애니데스크|anydesk|teamviewer|보안\s*앱)/gi },
  { id: "money", ko: "돈을 보내라고 해요", tip: "문자로 송금·이체를 요구하면 먼저 그 사람에게 원래 알던 번호로 직접 전화하세요.", w: 4,
    re: /(송금|이체|입금\s*(?:해|하|부탁|바람|요망|후)|계좌\s*(?:로|번호)|안전\s*계좌|보증금|수수료|선납|상품권|기프트\s*카드|핀\s*번호|문화상품권|구글\s*기프트)/gi },
  { id: "private", ko: "개인정보·인증번호를 달라고 해요", tip: "주민번호·비밀번호·인증번호·신분증 사진은 누구에게도 보내지 마세요.", w: 4,
    re: /(주민\s*(?:등록)?\s*번호|비밀\s*번호|인증\s*번호|보안\s*카드|\bOTP\b|신분증\s*(?:사진|앞뒤|찍어|보내|촬영)|카드\s*(?:번호|앞뒤|사진)|계좌\s*비번|공인\s*인증서|공동\s*인증서)/gi },
  { id: "scare", ko: "결제·도용이 됐다며 놀라게 해요", tip: "놀라서 문자 속 번호로 전화하면 가짜 상담원이 받아요. 카드사·은행 대표번호로 직접 확인하세요.", w: 2,
    re: /(결제\s*(?:가\s*)?(?:완료|승인)|승인\s*[\d,]+\s*원|비정상\s*(?:로그인|접속)|본인\s*(?:이\s*)?(?:아닌\s*경우|아닐\s*(?:경우|시)|아니면|아닌\s*경우에는)|본인이\s*신청하지|도용|명의\s*(?:도용|연루)|대포\s*통장|범죄에\s*연루)/gi },
  { id: "urgent", ko: "서두르라고 재촉해요", tip: "'오늘까지', '즉시'처럼 재촉하는 건 생각할 틈을 주지 않으려는 거예요.", w: 2,
    re: /(오늘\s*(?:중|까지|만)|즉시|긴급|급하게|급해|바로\s*(?:연락|확인)|기한\s*내|소멸|정지\s*예정|24시간|마감\s*임박)/gi },
  { id: "family", ko: "가족이라며 새 번호로 연락했어요", tip: "가족이 새 번호라고 하면, 원래 번호로 전화해서 꼭 목소리로 확인하세요.", w: 3,
    re: /((?:엄마|아빠|어머니|아버지|아들|딸|할머니|할아버지)[^\n]{0,15}(?:폰|휴대폰|핸드폰|액정|고장|수리|임시|이\s*번호))|(?:폰|휴대폰|핸드폰|액정)[^\n]{0,8}(?:깨|고장|수리|분실)|임시\s*폰|이\s*번호로\s*(?:문자|연락|저장)/gi },
  { id: "agency", ko: "기관 이름을 대요", tip: "검찰·경찰·금감원은 문자나 전화로 돈을 옮기라고 하지 않아요.", w: 2,
    re: /(검찰|지검|경찰청|사이버\s*수사|금융\s*감독원|금감원|법원|국세청|건강보험\s*공단|국민연금|우체국|관세청)/gi },
  { id: "bait", ko: "공짜·환급·당첨으로 꾀어요", tip: "모르는 지원금·환급·당첨은 해당 기관 대표번호나 공식 누리집에서 직접 확인하세요.", w: 2,
    re: /(지원금|환급|당첨|무료\s*(?:지급|증정)|저금리|대환\s*대출|한도\s*조회|원금\s*보장|고수익|수익\s*인증|수익률?\s*\d+\s*%|평균\s*수익|추천\s*주|무료\s*추천|리딩방)/gi },
  { id: "event", ko: "부고·청첩장·사진 확인을 핑계로 해요", tip: "부고·청첩장 링크는 보낸 사람에게 전화로 먼저 확인하세요.", w: 2,
    re: /(부고|별세|장례|청첩장|결혼합니다|돌잔치|사진\s*(?:확인|올렸))/gi },
  { id: "foreign", ko: "국외 발신·웹 발신 문자예요", tip: "[국외발신]·[Web발신] 표시가 있는 금융·기관 문자는 특히 조심하세요.", w: 1,
    re: /(\[?국외\s*발신\]?|\[?국제\s*발신\]?|\[Web발신\])/gi },
  { id: "callnow", ko: "모르는 번호로 전화하라고 해요", tip: "문자에 적힌 번호 말고, 그 기관의 대표번호를 직접 찾아 전화하세요.", w: 1,
    re: /((?:고객\s*센터|상담|문의)[^\n]{0,10}(?:0\d{1,2}[-\s]?\d{3,4}[-\s]?\d{4}|1[5-9]\d{2}[-\s]?\d{4}))|(\d{3,4}[-\s]?\d{4}\s*(?:로|으로)\s*(?:연락|전화))/gi },
];

export function ruleScan(text) {
  const hits = [];
  const urlRanges = [];
  for (const id of ["link", "short"]) {
    const re = SIGNALS.find((x) => x.id === id).re;
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text))) { urlRanges.push([m.index, m.index + m[0].length]); if (!m[0].length) re.lastIndex++; }
  }
  const inUrl = (f) => urlRanges.some(([a, b]) => f.start >= a && f.end <= b);
  for (const s of SIGNALS) {
    s.re.lastIndex = 0;
    let found = [];
    let m;
    while ((m = s.re.exec(text))) { found.push({ start: m.index, end: m.index + m[0].length, text: m[0] }); if (!m[0].length) s.re.lastIndex++; }
    if (s.id !== "link" && s.id !== "short") found = found.filter((f) => !inUrl(f));
    // '자동이체'는 송금 요구가 아님 (iOS 16.3 이하 호환을 위해 정규식 lookbehind 대신 여기서 거름)
    if (s.id === "money") found = found.filter((f) => !(f.text === "이체" && /자동\s*$/.test(text.slice(Math.max(0, f.start - 4), f.start))));
    if (found.length) hits.push({ id: s.id, ko: s.ko, tip: s.tip, w: s.w, found });
  }
  const short = hits.find((h) => h.id === "short");
  if (short && !hits.some((h) => h.id === "link")) {
    const L = SIGNALS.find((x) => x.id === "link");
    hits.unshift({ id: "link", ko: L.ko, tip: L.tip, w: L.w, found: short.found });
  }
  return hits;
}

// ---------- AI ----------
export async function loadEmbedder(T, onProgress = () => {}) {
  const files = {};
  const ext = await T.pipeline("feature-extraction", EMB_MODEL, {
    dtype: "q8",
    progress_callback: (p) => {
      if (p.status === "progress" && p.total) {
        files[p.file] = [p.loaded, p.total];
        const v = Object.values(files);
        onProgress(v.reduce((a, x) => a + x[0], 0) / v.reduce((a, x) => a + x[1], 0));
      }
    },
  });
  const embed = async (arr) => (await ext(arr.map((x) => PRE + x), { pooling: "mean", normalize: true })).tolist();
  const bank = [];
  for (const [k, t] of Object.entries(SCAM_TYPES)) for (const s of t.ex) bank.push({ type: k, s });
  for (const s of NORMAL_EX) bank.push({ type: "normal", s });
  const vecs = await embed(bank.map((b) => b.s));
  bank.forEach((b, i) => (b.v = vecs[i]));
  return { embed, bank };
}

const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);

// 받은 문자와 가장 가까운 예시 5개를 찾아, 그중 사기 예시가 차지하는 비율(유사도 가중)을 봅니다.
export async function aiScan(E, text) {
  const clean = text.replace(/https?:\/\/\S+/g, " ").replace(/\s+/g, " ").trim().slice(0, 500);
  const [v] = await E.embed([clean]);
  const sims = E.bank.map((b) => ({ b, sim: dot(v, b.v) })).sort((a, b) => b.sim - a.sim);
  const k = sims.slice(0, 5);
  const scamShare = k.reduce((a, x) => a + (x.b.type !== "normal" ? x.sim : 0), 0) / k.reduce((a, x) => a + x.sim, 0);
  const topScam = sims.find((x) => x.b.type !== "normal");
  return { scamShare, topType: topScam.b.type, topSim: topScam.sim, nearest: topScam.b.s, neighbors: k.map((x) => x.b.type) };
}

// 규칙 점수 + AI 유사도 → 판정
export function judge(hits, ai) {
  let score = hits.reduce((a, h) => a + h.w, 0);
  // 위험한 조합: 링크+(돈·개인정보·앱) / 가족사칭+(돈·개인정보)
  const has = (id) => hits.some((h) => h.id === id);
  if (has("link") && (has("money") || has("private") || has("apk"))) score += 2;
  if (has("family") && (has("money") || has("private"))) score += 3;
  let aiPart = 0;
  if (ai) {
    if (ai.scamShare >= 0.8) aiPart = 3;
    else if (ai.scamShare >= 0.6) aiPart = 1.5;
    else if (ai.scamShare <= 0.2) aiPart = -2;
    score += aiPart;
  }
  const level = score >= 7 ? "danger" : score >= 3.5 ? "caution" : "ok";
  const type = ai && ai.scamShare >= 0.6 ? ai.topType : null;
  return { score: +score.toFixed(1), level, aiPart, type };
}

/* 계산기(calc.html), 뽑기 기록(records.html), 시뮬레이션(simulation.html)이 함께 쓰는 옵션 데이터, 확률 모델, 표시 함수 */
/* ───────── 데이터: [직업, 옵션, 나올 확률(%), 최대치(%), 감소형?]  최소치는 모두 0.1 ───────── */
const RAW = [
 ["광부","곡괭이질 시간 감소",1.1628,4],["광부","정타 +3 확률",1.1628,20],["광부","노다지 확률 증가",1.1628,30],
 ["광부","광석 하나 더 확률",1.1628,2],["광부","주괴 하나 더 확률",1.1628,3],["광부","제련 시간 감소",1.1628,10],
 ["약초꾼","캐는 시간 감소",1.1628,15],["약초꾼","2개짜리 흙더미 확률",1.1628,6],["약초꾼","약초 하나 더 확률",1.1628,2],
 ["약초꾼","산삼 한 뿌리 더 확률",1.1628,13],["약초꾼","귀한 약초 확률",1.1628,6],["약초꾼","산삼 확률 증가",1.1628,15],
 ["나무꾼","한 방 확률",0.99668,7],["나무꾼","피해 +1 확률",0.99668,20],["나무꾼","통나무 끌기 시간 감소",0.99668,7],
 ["나무꾼","나무 하나 더 확률",0.99668,2],["나무꾼","섬유, 고무, 과일 확률",0.99668,9],["나무꾼","고목 확률",0.99668,1],
 ["나무꾼","큰 나무 확률",0.99668,10],
 ["낚시꾼","대물 확률 증가",1.1628,15],["낚시꾼","초대물 확률",1.1628,7],["낚시꾼","좋은 물고기 확률 증가",1.1628,15],
 ["낚시꾼","입질 대기 시간 감소",1.1628,6],["낚시꾼","물고기 한 마리 더 확률",1.1628,2],["낚시꾼","미끼 아낄 확률",1.1628,16],
 ["농사꾼","농사 동작 시간 감소",1.3953,10],["농사꾼","가꾸기 뜰 확률",1.3953,7,true],["농사꾼","작물 하나 더 확률",1.3953,2],
 ["농사꾼","대풍 확률",1.3953,2],["농사꾼","왕호박 씨앗 확률 증가",1.3953,25],
 ["건설","기술 확인 뜰 확률",2.3256,3,true],["건설","시공 시간 감소",2.3256,5],["건설","건설 보수 증가",2.3256,3],
 ["환경미화","봉투 꺼내기, 싣기 시간 감소",1.3953,10],["환경미화","던지기 힘 차는 시간 감소",1.3953,12],
 ["환경미화","환경미화 보수 증가",1.3953,2],["환경미화","재료 확률",1.3953,9],["환경미화","재료 하나 더 확률",1.3953,20],
 ["물류","택배 보수 증가",1.7442,3],["물류","트럭 보수 증가",1.7442,3],["물류","포장 보수 증가",1.7442,3],["물류","물류 보수 증가",1.7442,2],
 ["세차","물통 최대량 증가",0.87209,15],["세차","물 채우는 시간 감소",0.87209,16],["세차","분사 물 사용량 감소",0.87209,10],
 ["세차","닦는 범위 증가",0.87209,2],["세차","깔끔 수당 확률",0.87209,10],["세차","깔끔 수당",0.87209,6],
 ["세차","세차 보수 증가",0.87209,2],["세차","기여 보너스",0.87209,6],
 ["요리 알바","일품 확률",1.7442,2],["요리 알바","일품 하나 더 확률",1.7442,20],["요리 알바","조리 시간 감소",1.7442,2],
 ["요리 알바","요리 알바 보수 증가",1.7442,2],
 ["털이","소음 감소",3.4884,10],["털이","집 안 뒤지기 시간 감소",3.4884,8],["털이","우편함 털이 시간 감소",6.9767,14],
 ["한탕","폐차 수당 증가",3.4884,3],["한탕","폐차 재료 하나 더 확률",3.4884,20],["한탕","드릴 시간 감소",6.9767,8],
 ["생활","기력 회복량 증가",0.77519,8],["생활","달릴 수 있는 시간 증가",0.77519,6],["생활","달리는 속도 증가",0.77519,2]
];
const OPTIONS = {};
RAW.forEach((r, i) => { OPTIONS[r[1]] = {job: r[0], name: r[1], prob: r[2], lo: 0.1, hi: r[3], neg: !!r[4], idx: i}; });
// 도구에만 붙는 옵션. 나올 확률과 최대치를 몰라 위 표(확률 계산, 시뮬레이션)에는 넣지 않고, 티어 리스트와 거래 게시판에서만 쓴다
const TOOL_ONLY = [{job: "광부", name: "바위마다 정타", unit: "번", lo: 1}];
TOOL_ONLY.forEach(t => { OPTIONS[t.name] = {...t, prob: null, hi: null, neg: false, tool: true, idx: RAW.length}; });
const unitOf = name => OPTIONS[name] && OPTIONS[name].unit || "%";
// 화면에 보여 줄 전체 옵션 이름. 도구 전용은 같은 직업의 맨 뒤에 놓는다
const NAMES = [...new Set(RAW.map(r => r[0]))].flatMap(j => [...RAW.filter(r => r[0] === j).map(r => r[1]), ...TOOL_ONLY.filter(t => t.job === j).map(t => t.name)]);

/* ───────── 부위와 도구 ───────── */
// 위 표의 최대치는 옷 기준이다. 도구는 더 높게 나올 수 있고 최대치를 아직 모르므로, 100%까지 받고 품질은 계산하지 않는다.
const CLOTHES = ["머리", "상의", "하의", "신발"], TOOLS = ["곡괭이", "삽", "낚시대", "도끼"], PARTS = [...CLOTHES, ...TOOLS];
const isTool = part => TOOLS.includes(part), maxOf = (name, part) => isTool(part) || OPTIONS[name].tool ? 100 : OPTIONS[name].hi;
const PART_WORDS = [["머리", /모자|뿔|비니|헬멧|머리띠|가발|베레|캡(?![가-힣])|햇(?![가-힣])|두건/g], ["신발", /부츠|슈즈|스니커즈|신발|운동화|런닝화|워커|구두|샌들|슬리퍼|로퍼|힐(?![가-힣])/g],
  ["하의", /하의|바지|슬림핏|팬츠|청바지|치마|스커트|레깅스|반바지|진(?![가-힣])/g], ["상의", /상의|셔츠|후드|코트|자켓|재킷|점퍼|패딩|니트|스웨터|조끼|가디건|블라우스|드레스|원피스|맨투맨|티(?![가-힣])/g],
  ["곡괭이", /곡괭이/g], ["낚시대", /낚[시싯]대/g], ["도끼", /도끼/g], ["삽", /삽(?![가-힣])/g]];
// 아이템 이름으로 부위 짐작. "정장 바지"처럼 종류는 이름 끝에 오므로 가장 뒤에 나온 낱말을 따른다
function guessPart(name) {
  let best = null, at = -1;
  for (const [part, re] of PART_WORDS) for (const m of (name || "").matchAll(re)) if (m.index > at) { at = m.index; best = part; }
  return best;
}

/* ───────── 공용 계산 ───────── */
function quality(name, value) {
  const o = OPTIONS[name];
  if (!o || o.tool || value == null || isNaN(value)) return null;
  return (Math.abs(value) - o.lo) / (o.hi - o.lo);
}
// 상위 절반(최대치의 절반 초과)에서 나온 수치인지
const isHigh = (name, v) => Math.abs(v) > OPTIONS[name].hi / 2 + 1e-9;

// ── 수치가 뽑히는 방식 (통계 자료로 추정한 모델) ──
// 게임에는 "나올 확률"과 "최소 ~ 최대"만 표시되지만, 뽑기 기록을 보면
//   · 수치는 0.1 단위로 나오고
//   · 하위 절반(최소 ~ 최대의 절반)에서 약 90%, 상위 절반(최대의 절반 초과 ~ 최대)에서 약 10%가 나오며
//   · 각 절반 안에서는 수치가 고르게 나온다.
// 상위 절반이 나올 비율(P_HIGH)은 통계 자료에서 계산하므로 기록이 늘면 자동으로 바뀐다.
let QS = [], MODEL = null, P_HIGH = 0.10, STAT_N = 0, STAT_HIGH = 0;
function buildModel(qs) {                          // 그래프용: 품질 1% 단위 실제 기록(raw)과 모델 예상(d)
  const n = qs.length, raw = Array(100).fill(0);
  qs.forEach(q => raw[Math.min(Math.max(Math.floor(q * 100 + 1e-6), 0), 99)]++);
  const d = raw.map((_, i) => (i < 50 ? 1 - P_HIGH : P_HIGH) / 50);
  const tail = Array(101).fill(0);
  for (let i = 99; i >= 0; i--) tail[i] = tail[i + 1] + d[i];
  return {n, raw, d, tail, cut: 50};
}
function setStats(records) {
  const rs = (records || []).filter(r => OPTIONS[r.o] && !OPTIONS[r.o].tool && typeof r.v === "number" && typeof r.q === "number");
  STAT_N = rs.length; STAT_HIGH = rs.filter(r => isHigh(r.o, r.v)).length;
  if (STAT_N) P_HIGH = Math.min(Math.max(STAT_HIGH, 0.5) / STAT_N, 0.99);
  QS = rs.map(r => r.q);
  MODEL = QS.length ? buildModel(QS) : null;
}
// 이 수치 이상이 나올 확률
function pValueAtLeast(name, value) {
  const o = OPTIONS[name], half = Math.round(o.hi * 5), all = half * 2;      // 절반마다 0.1 단위 수치 개수
  const k = Math.min(Math.max(Math.round(Math.abs(value) * 10), 1), all);     // 0.1 → 1, 최대치 → all
  if (k <= half) return {p: P_HIGH + (1 - P_HIGH) * (half - k + 1) / half, high: false, exact: (1 - P_HIGH) / half};
  return {p: P_HIGH * (all - k + 1) / half, high: true, exact: P_HIGH / half};
}

/* ───────── 표시 형식 ───────── */
const num = v => (+v.toFixed(2)).toString();
const pct = (p, d) => (p * 100).toFixed(d == null ? (p < 0.001 ? 3 : p < 0.01 ? 2 : 1) : d) + "%";
// 옵션의 수치 범위 글자: "0.1 ~ 8%", 감소형은 "−0.1 ~ −7%"
const rangeText = o => o.tool ? "도구 전용, 최대치 모름" : (o.neg ? "−" : "") + o.lo + " ~ " + (o.neg ? "−" : "") + o.hi + "%";
function money(man) {              // 만원 단위
  man = Math.round(man);
  if (man >= 10000) { const e = Math.floor(man / 10000), r = Math.round((man % 10000) / 100) * 100;
    return e + "억" + (r ? " " + r.toLocaleString("ko-KR") + "만" : "") + "원"; }
  return man.toLocaleString("ko-KR") + "만원";
}
// "1억 6,600만원", "831회", "3.5%" → 숫자는 <b>, 단위는 <small> 로 나눠 넣는다.
function numUnit(el, text) {
  String(text).split(/([\d.,]+)/).forEach((part, i) => {
    if (!part) return;
    const e = document.createElement(i % 2 ? "b" : "small"); e.textContent = part; el.appendChild(e);
  });
  el.classList.add("nu");
  return el;
}

/* ───────── 두 구간 게이지 (계산 결과 카드와 뽑기 기록 표가 함께 씀) ───────── */
// 최소 ~ 최대를 한 줄로 놓고 최대치의 절반에서 나눈다. 왼쪽 = 하위 절반, 오른쪽 = 상위 절반.
const splitPos = o => (o.hi / 2 - o.lo) / (o.hi - o.lo);        // 나뉘는 위치 (0 ~ 1)
function gaugeEl(name, value, mini) {
  const o = OPTIONS[name], mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const q = Math.min(Math.max(quality(name, value), 0), 1), pos = q * 100, split = splitPos(o) * 100, high = isHigh(name, value);
  const g = mk("div", "gauge" + (mini ? " mini" : "") + (high ? " hi" : " lo"));
  g.setAttribute("role", "img");
  g.setAttribute("aria-label", `품질 ${pos.toFixed(1)}%, ${high ? "상위" : "하위"} 절반 구간`);
  const track = mk("div", "g-track"), zl = mk("i", "g-zone lo"), zh = mk("i", "g-zone hi"), fl = mk("i", "g-fill lo");
  zl.style.width = `calc(${split}% - 1px)`; zh.style.left = `calc(${split}% + 1px)`;
  fl.style.width = `min(${pos}%, calc(${split}% - 1px))`;
  track.append(zl, zh, fl);
  if (high) {
    const fh = mk("i", "g-fill hi"); fh.style.left = `calc(${split}% + 1px)`; fh.style.width = `max(0px, calc(${pos - split}% - 1px))`;
    track.appendChild(fh);
  }
  if (mini) { g.appendChild(track); return g; }
  const mark = mk("b", "g-mark"); mark.style.left = pos + "%"; track.appendChild(mark);
  const zones = mk("div", "g-zones");
  const a = mk("span", high ? "" : "on", "하위 절반 "); a.style.width = split + "%"; a.appendChild(mk("b", "", "약 " + pct(1 - P_HIGH, 0)));
  const b = mk("span", high ? "on" : "", "상위 절반 "); b.appendChild(mk("b", "", "약 " + pct(P_HIGH, 0)));
  zones.append(a, b);
  const sign = o.neg ? "−" : "", scale = mk("div", "g-scale");
  const mid = mk("span", "mid", sign + num(o.hi / 2) + "%"); mid.style.left = split + "%";
  scale.append(mk("span", "", sign + o.lo + "%"), mid, mk("span", "", sign + o.hi + "%"));
  g.append(zones, track, scale);
  return g;
}
if (typeof module !== "undefined") module.exports = {RAW, OPTIONS, NAMES, PARTS, isTool, maxOf, unitOf, quality};      // 거래 게시판 서버(worker)가 같은 표를 씀

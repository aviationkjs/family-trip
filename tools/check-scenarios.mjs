// scenarios.json 형식 검사. GitHub Actions와 내 컴퓨터(node tools/check-scenarios.mjs) 둘 다에서 돈다.
import { readFileSync } from "node:fs";
const file = new URL("../scenarios.json", import.meta.url);
const errors = [];
let D;
try { D = JSON.parse(readFileSync(file, "utf8")); }
catch (e) { console.error("❌ scenarios.json을 읽을 수 없어요 (쉼표·따옴표를 확인하세요): " + e.message); process.exit(1); }

const need = (cond, msg) => { if (!cond) errors.push(msg); };
const str = (v) => typeof v === "string" && v.trim().length > 0;
const arr = (k, min) => { need(Array.isArray(D[k]) && D[k].length >= min, `"${k}"는 ${min}개 이상인 목록이어야 해요`); return Array.isArray(D[k]) ? D[k] : []; };

need(Number.isInteger(D.version), '"version"은 숫자여야 해요');
arr("places", 1).forEach((p, i) => need(str(p.name) && str(p.intro), `places ${i + 1}번째: name, intro가 필요해요`));
arr("foods", 8).forEach((f, i) => need(str(f.name) && str(f.amount), `foods ${i + 1}번째: name, amount가 필요해요`));
arr("traits", 8).forEach((t, i) => need(str(t) || (str(t.name) && (t.clue === undefined || typeof t.clue === "string")), `traits ${i + 1}번째: 글자 또는 {name, clue} 형태여야 해요`));
const ids = new Set(["blackout", "misdelivery", "fridgelock", "party", "cctv"]);
arr("events", 0).forEach((e, i) => need(str(e.id) && str(e.name) && str(e.text), `events ${i + 1}번째: id, name, text가 필요해요`) || (e.id && !ids.has(e.id) && console.warn(`⚠️ events "${e.id}"는 게임 코드가 모르는 사건이라 글만 보여요`)));
arr("fakeActions", 1).forEach((a, i) => need(str(a.button) && str(a.result), `fakeActions ${i + 1}번째: button, result가 필요해요`));
need(D.smell && ["parity", "pair", "notThief", "neighbor"].every((k) => str(D.smell[k])), 'smell에 parity, pair, notThief, neighbor 문장이 모두 필요해요');
need(typeof D.eventChance === "number" && D.eventChance >= 0 && D.eventChance <= 1, "eventChance는 0~1 사이 숫자여야 해요");
need(D.traceTruth === undefined || (typeof D.traceTruth === "number" && D.traceTruth >= 0 && D.traceTruth <= 1), "traceTruth는 0~1 사이 숫자여야 해요");
if (D.situations) arr("situations", 0).forEach((s, i) => need(str(s), `situations ${i + 1}번째가 비어 있어요`));

// 시즌 이야기
const placeNames = new Set((D.places || []).map((p) => p.name)), chIds = new Set();
(D.seasons || []).forEach((se, si) => {
  need(str(se.title) && Array.isArray(se.chapters) && se.chapters.length, `seasons ${si + 1}번째: title과 chapters가 필요해요`);
  (se.chapters || []).forEach((c, ci) => {
    const at = `seasons ${si + 1} / ${ci + 1}화`;
    need(str(c.id) && /^[A-Za-z0-9_-]+$/.test(c.id), `${at}: id는 영문·숫자·-·_ 만 써요`);
    need(!chIds.has(c.id), `${at}: id "${c.id}"가 겹쳐요`); chIds.add(c.id);
    need(str(c.title) && str(c.intro) && str(c.townEnd) && str(c.thiefEnd), `${at}: title, intro, townEnd, thiefEnd가 필요해요`);
    need(!c.place || placeNames.has(c.place), `${at}: place "${c.place}"가 places 목록에 없어요`);
  });
});

if (errors.length) { console.error("❌ scenarios.json 문제 " + errors.length + "개\n- " + errors.join("\n- ")); process.exit(1); }
console.log(`✅ scenarios.json 정상 · 장소 ${D.places.length} · 야식 ${D.foods.length} · 직업 ${D.traits.length} · 상황 ${(D.situations || []).length} · 시즌 화 ${chIds.size}`);

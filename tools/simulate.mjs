// 규칙 엔진(mafia/core.js)으로 가상의 판을 수백 번 끝까지 돌려 본다. 멈추거나 오류가 나면 실패.
import { readFileSync } from "node:fs";
import vm from "node:vm";
const ctx = { console, Math, Object, Array, String, Number, JSON };
ctx.globalThis = ctx;
vm.runInNewContext(readFileSync(new URL("../mafia/core.js", import.meta.url), "utf8"), ctx);
const C = ctx.MafiaCore;
const D = JSON.parse(readFileSync(new URL("../scenarios.json", import.meta.url), "utf8"));
const GAMES = +(process.argv[2] || 400);

function set(obj, path, val) {
  const ks = path.split("/"); let o = obj;
  for (let i = 0; i < ks.length - 1; i++) { if (o[ks[i]] == null || typeof o[ks[i]] !== "object") o[ks[i]] = {}; o = o[ks[i]]; }
  if (val === null) delete o[ks[ks.length - 1]]; else o[ks[ks.length - 1]] = JSON.parse(JSON.stringify(val));
}
const apply = (room, up) => Object.keys(up).forEach((k) => set(room, k, up[k]));
const rand = (a) => a[Math.floor(Math.random() * a.length)];

let wins = { town: 0, thief: 0 }, saves = 0, maxDay = 0, ghosts = 0, days4 = { on: [], off: [] }, chapters = C.allChapters(D);
for (let g = 0; g < GAMES; g++) {
  const n = 4 + (g % 5), room = { code: "1234", meta: { host: "u1", status: "lobby", day: 0, round: 1, opts: { guard: g % 2 === 0, lives2: g % 4 < 2, ghost: g % 3 === 0 }, chapter: g % 3 ? null : rand(chapters).id }, players: {} };
  for (let i = 1; i <= n; i++) room.players["u" + i] = { name: "사람" + i, joinedAt: i, online: true };
  if (!C.canStart(room)) throw new Error("시작 불가 " + n);
  let t = 0;
  apply(room, C.startGame(room, D, t));
  let guard = 0;
  for (let tick = 0; tick < 500 && room.meta.status !== "end"; tick++) {
    t += 1000;
    const m = room.meta, key = C.phaseKey(m), alive = C.aliveUids(room), seats = alive.map((u) => C.seatOf(room, u));
    alive.forEach((u) => {
      const r = C.roleOf(room, u), me = C.seatOf(room, u);
      if (m.status === "night" && r !== "citizen" && r !== "smeller" && Math.random() < 0.9) {
        const opts = seats.filter((s) => r === "guard" || s !== me);
        set(room, `actions/${m.day}/${u}`, { target: rand(opts) });
      }
      if (m.status === "vote" && Math.random() < 0.95) set(room, `votes/${m.day}/${m.round}/${u}`, Math.random() < 0.1 ? 0 : rand((m.candidates || seats).filter((s) => s !== me).concat(m.candidates ? m.candidates : [])));
      if (Math.random() < 0.7) room.players[u].ready = key;
    });
    Object.keys(room.players).forEach((u) => { if (C.canGhost(room, u) && !(room.ghost || {})[u] && Math.random() < 0.3) set(room, `ghost/${u}`, { type: rand(Object.keys(C.GHOST)) }); });
    if (Math.random() < 0.05) t += 200000; // 가끔 시간 초과
    const up = C.step(room, D, t);
    if (up) { if (up["meta/status"] === "end") { var endRoom = JSON.parse(JSON.stringify(room)); endRoom.code = "1234"; } apply(room, up); }
  }
  if (room.meta.status !== "end") throw new Error(`판 ${g}: 500번 안에 안 끝남 (${room.meta.status} ${room.meta.day}일)`);
  const rec = C.buildRecord(endRoom, D, room.meta.winner, t);
  if (!rec.history.seats || Object.keys(rec.history.seats).length !== n) throw new Error("기록 자리 수 오류");
  if (Object.keys(rec.stats).length !== n) throw new Error("전적 인원 오류");
  const wonCount = Object.values(rec.stats).reduce((a, s) => a + s.wins, 0);
  if (!wonCount) throw new Error("이긴 사람이 없음");
  Object.values(rec.history.days).forEach((d) => { if (d.night && d.night.saved) saves++; });
  JSON.stringify(rec); // Firebase에 못 쓰는 값(undefined)이 없는지
  if (JSON.stringify(rec).includes("undefined")) throw new Error("undefined 포함");
  ghosts += Object.keys((room.public || {}).ghost || {}).length;
  Object.values((room.public || {}).ghost || {}).forEach((x) => { if (!x.text || x.text.includes("{")) throw new Error("유령 단서 오류"); });
  if (n === 4) days4[room.meta.opts.lives2 ? "on" : "off"].push(room.meta.day);
  wins[room.meta.winner]++; maxDay = Math.max(maxDay, room.meta.day);
  const again = C.resetRoom(room, D); apply(room, again);
  if (room.meta.status !== "lobby" || room.secret) throw new Error("한 판 더 실패");
}
console.log(`✅ ${GAMES}판 모두 정상 종료 · 시민 승 ${wins.town} / 도둑 승 ${wins.thief} · 지킴이 방어 ${saves}번 · 최장 ${maxDay}일 · 유령 단서 ${ghosts}번`);
const avg = (a) => (a.reduce((x, y) => x + y, 0) / (a.length || 1)).toFixed(1);
console.log(`   4명 판 평균 길이: 야식 2개 켬 ${avg(days4.on)}일 / 끔 ${avg(days4.off)}일`);

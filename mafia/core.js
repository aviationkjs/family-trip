/* 야식 도둑 마피아 실시간판 - 규칙 계산 (화면·서버와 무관한 순수 함수)
   심판 폰이 step()을 돌려 나온 변경분을 rooms/{방번호}에 그대로 쓴다. */
(function (root) {
  "use strict";
  var ROLES = { 4: [1, 1, 0, 2], 5: [1, 1, 1, 2], 6: [1, 1, 1, 3], 7: [2, 1, 1, 3], 8: [2, 1, 1, 4] }; // 도둑, 탐정, 냄새쟁이, 시민
  var SEC = { role: 90, night: 60, morning: 60, talk: 120, vote: 30, verdict: 20 };
  var RNAME = { thief: "야식 도둑", detective: "탐정", smeller: "냄새쟁이", guard: "냉장고 지킴이", citizen: "시민" };

  var rnd = Math.random;
  function setRandom(fn) { rnd = fn; }
  function pick(a) { return a[Math.floor(rnd() * a.length)]; }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

  // ---------- 방 상태 읽기 도우미 ----------
  function phaseKey(m) { return (m.status || "") + "-" + (m.day || 0) + "-" + (m.round || 1); }
  function players(room) { return room.players || {}; }
  function seated(room) { var p = players(room); return Object.keys(p).filter(function (u) { return p[u].seat; }); }
  function aliveUids(room) { var p = players(room); return seated(room).filter(function (u) { return p[u].alive === true; }); }
  function uidOfSeat(room, s) { var p = players(room); return Object.keys(p).filter(function (u) { return p[u].seat === s; })[0]; }
  function seatOf(room, u) { return (players(room)[u] || {}).seat; }
  function roleOf(room, u) { return ((room.secret || {})[u] || {}).role; }
  function roleOfSeat(room, s) { return roleOf(room, uidOfSeat(room, s)); }
  function scene(room) { return ((room.public || {}).scene) || {}; }
  function normTraits(D) { return (D.traits || []).map(function (t) { return typeof t === "string" ? { name: t, clue: "" } : t; }); }

  function judge(room, aliveList) {
    var t = aliveList.filter(function (u) { return roleOf(room, u) === "thief"; }).length, c = aliveList.length - t;
    if (t === 0) return "town";
    if (t >= c) return "thief";
    return "";
  }

  // ---------- 단서 ----------
  function fill(tpl, o) { return String(tpl).replace(/\{(\w+)\}/g, function (_, k) { return o[k]; }); }
  function smellClue(room, D, d, aliveList) {
    var sc = scene(room), n = sc.n, smellerSeat = aliveList.map(function (u) { return seatOf(room, u); }).filter(function (s) { return roleOfSeat(room, s) === "smeller"; })[0];
    var aliveSeats = aliveList.map(function (u) { return seatOf(room, u); });
    var thieves = aliveSeats.filter(function (s) { return roleOfSeat(room, s) === "thief"; });
    var t = pick(thieves), who = thieves.length > 1 ? "도둑 중 한 명은" : "도둑은";
    var innocents = aliveSeats.filter(function (s) { return roleOfSeat(room, s) !== "thief" && s !== smellerSeat; });
    var T = D.smell;
    if (sc.fakeNight === d) {
      if (innocents.length >= 2) { var two = shuffle(innocents).slice(0, 2).sort(function (a, b) { return a - b; }); return fill(T.pair, { who: who, a: two[0], b: two[1] }); }
      return fill(T.notThief, { a: t });
    }
    var type = pick(["parity", "pair", "notThief", "neighbor"]);
    if (type === "parity") return fill(T.parity, { who: who, p: t % 2 ? "홀수" : "짝수" });
    if (type === "pair" && innocents.length) { var o = pick(innocents), pr = [t, o].sort(function (a, b) { return a - b; }); return fill(T.pair, { who: who, a: pr[0], b: pr[1] }); }
    if (type === "notThief" && innocents.length) return fill(T.notThief, { a: pick(innocents) });
    return fill(T.neighbor, { who: who, a: pick([t === 1 ? n : t - 1, t === n ? 1 : t + 1]) });
  }
  function traceOf(room, D, aliveList) {
    var sc = scene(room), seats = aliveList.map(function (u) { return seatOf(room, u); });
    var thieves = seats.filter(function (s) { return roleOfSeat(room, s) === "thief"; }), others = seats.filter(function (s) { return roleOfSeat(room, s) !== "thief"; });
    var truth = typeof D.traceTruth === "number" ? D.traceTruth : 0.7;
    var src = (rnd() < truth || !others.length) ? pick(thieves) : pick(others);
    var c = ((sc.info || {})[src] || {}).clue;
    return c || (D.morningLines && D.morningLines.length ? pick(D.morningLines) : "");
  }
  function cctvClue(room, D, aliveList) {
    var sc = scene(room), seats = aliveList.map(function (u) { return seatOf(room, u); });
    var thieves = seats.filter(function (s) { return roleOfSeat(room, s) === "thief"; }), t = pick(thieves), who = thieves.length > 1 ? "도둑 중 한 명은" : "도둑은";
    if (rnd() < 0.5) return "CCTV 속 그림자: " + fill(D.smell.parity, { who: who, p: t % 2 ? "홀수" : "짝수" });
    return "CCTV 속 그림자: " + fill(D.smell.neighbor, { who: who, a: pick([t === 1 ? sc.n : t - 1, t === sc.n ? 1 : t + 1]) });
  }

  // ---------- 판 시작 ----------
  // ---------- 시즌 이야기 ----------
  function allChapters(D) {
    var out = [];
    (D.seasons || []).forEach(function (se) { (se.chapters || []).forEach(function (c, i) { out.push({ id: c.id, season: se.title, no: i + 1, title: c.title, place: c.place || "", intro: c.intro || "", townEnd: c.townEnd || "", thiefEnd: c.thiefEnd || "" }); }); });
    return out;
  }
  function findChapter(D, id) { return allChapters(D).filter(function (c) { return c.id === id; })[0] || null; }
  // 시민 팀이 이긴 화는 다음 화를 연다. progress = { 화id: { plays, townWins } }
  function unlockedChapters(D, progress) {
    var open = {}, prog = progress || {};
    (D.seasons || []).forEach(function (se) {
      (se.chapters || []).forEach(function (c, i) {
        if (i === 0 || ((prog[se.chapters[i - 1].id] || {}).townWins || 0) > 0) open[c.id] = true;
      });
    });
    return open;
  }
  function nextChapter(D, id) {
    var list = allChapters(D);
    for (var i = 0; i < list.length - 1; i++) if (list[i].id === id) return list[i + 1].id;
    return id;
  }

  function canStart(room) {
    var n = Object.keys(players(room)).length;
    return n >= 4 && n <= 8 && (room.meta || {}).status === "lobby";
  }
  function startGame(room, D, now) {
    var p = players(room), order = Object.keys(p).sort(function (a, b) { return (p[a].joinedAt || 0) - (p[b].joinedAt || 0); });
    var n = order.length, up = {}, cnt = ROLES[n], opts = (room.meta || {}).opts || {};
    if (!cnt) return null;
    var guard = opts.guard && n >= 5 ? 1 : 0;
    var roleList = [];
    [["thief", cnt[0]], ["detective", cnt[1]], ["smeller", cnt[2]], ["guard", guard], ["citizen", cnt[3] - guard]].forEach(function (x) { for (var i = 0; i < x[1]; i++) roleList.push(x[0]); });
    roleList = shuffle(roleList);
    var thiefSeats = [];
    order.forEach(function (u, i) { if (roleList[i] === "thief") thiefSeats.push(i + 1); });
    order.forEach(function (u, i) {
      var s = i + 1;
      up["players/" + u + "/seat"] = s; up["players/" + u + "/alive"] = true; up["players/" + u + "/ready"] = null;
      up["players/" + u + "/lives"] = opts.lives2 ? 2 : null;
      up["secret/" + u] = { role: roleList[i], partners: roleList[i] === "thief" ? thiefSeats.filter(function (x) { return x !== s; }) : [] };
    });
    // 상황
    var foods = shuffle(D.foods), traits = shuffle(normTraits(D)), info = {};
    for (var s = 1; s <= n; s++) info[s] = { food: foods[(s - 1) % foods.length].name, amount: foods[(s - 1) % foods.length].amount, trait: traits[(s - 1) % traits.length].name, clue: traits[(s - 1) % traits.length].clue || "" };
    var ev = rnd() < (D.eventChance || 0) ? pick(D.events) : null;
    var ch = findChapter(D, (room.meta || {}).chapter), place = null;
    if (ch && ch.place) place = D.places.filter(function (pl) { return pl.name === ch.place; })[0] || null;
    up["public/scene"] = {
      n: n, place: place || pick(D.places), chapter: ch, situation: D.situations && D.situations.length ? pick(D.situations) : "",
      event: ev, info: info,
      lockNight: ev && ev.id === "fridgelock" ? 1 + Math.floor(rnd() * 2) : ev && ev.id === "party" ? 1 : 0,
      fakeNight: ev && ev.id === "misdelivery" ? 1 + Math.floor(rnd() * 3) : 0,
      cctv: !!(ev && ev.id === "cctv")
    };
    up["meta/status"] = "role"; up["meta/day"] = 0; up["meta/round"] = 1; up["meta/deadline"] = now + SEC.role * 1000;
    up["meta/n"] = n; up["meta/startedAt"] = now; up["meta/winner"] = null; up["meta/pendingWin"] = null; up["meta/candidates"] = null;
    return up;
  }
  // 같은 사람끼리 한 판 더: 대기실로 되돌린다
  function resetRoom(room, D) {
    var m = room.meta || {}, up = {};
    if (D && m.chapter && m.winner === "town") up["meta/chapter"] = nextChapter(D, m.chapter);
    var base = { secret: null, "private": null, actions: null, votes: null, "public": null };
    Object.keys(base).forEach(function (k) { up[k] = base[k]; });
    up.ghost = null;
    Object.keys(players(room)).forEach(function (u) { up["players/" + u + "/lives"] = null; up["players/" + u + "/seat"] = null; up["players/" + u + "/alive"] = null; up["players/" + u + "/ready"] = null; });
    up["meta/status"] = "lobby"; up["meta/day"] = 0; up["meta/round"] = 1; up["meta/deadline"] = null; up["meta/winner"] = null; up["meta/pendingWin"] = null; up["meta/candidates"] = null;
    return up;
  }

  // ---------- 단계 전환 ----------
  function enterNight(room, D, d, now) {
    var up = { "meta/status": "night", "meta/day": d, "meta/round": 1, "meta/deadline": now + SEC.night * 1000, "meta/pendingWin": null, "meta/candidates": null };
    var alive = aliveUids(room);
    alive.forEach(function (u) { if (roleOf(room, u) === "smeller") up["private/" + u + "/smell/" + d] = smellClue(room, D, d, alive); });
    return up;
  }
  function nightUpkeep(room, D) {
    var m = room.meta, d = m.day, up = {}, acts = ((room.actions || {})[d]) || {}, priv = room["private"] || {}, sc = scene(room);
    var alive = aliveUids(room);
    alive.forEach(function (u) {
      var r = roleOf(room, u), a = acts[u];
      if (r === "detective" && a && a.target && !(sc.event && sc.event.id === "blackout" && d === 1)) {
        var cur = ((priv[u] || {}).checks || {})[d];
        if (!cur || cur.target !== a.target) up["private/" + u + "/checks/" + d] = { target: a.target, thief: roleOfSeat(room, a.target) === "thief" };
      }
      if (r === "guard" && a && a.target) {
        var g = ((priv[u] || {}).guards || {})[d];
        if (g !== a.target) up["private/" + u + "/guards/" + d] = a.target;
      }
      if (r === "thief") {
        alive.forEach(function (o) {
          if (o === u || roleOf(room, o) !== "thief") return;
          var pt = (acts[o] && acts[o].target) || 0, curp = (((priv[u] || {}).partnerPick || {})[d]) || 0;
          if (pt !== curp) up["private/" + u + "/partnerPick/" + d] = pt;
        });
      }
    });
    return up;
  }
  function resolveNight(room, D, now) {
    var m = room.meta, d = m.day, sc = scene(room), alive = aliveUids(room), acts = ((room.actions || {})[d]) || {}, up = {};
    var thieves = alive.filter(function (u) { return roleOf(room, u) === "thief"; });
    var targets = alive.filter(function (u) { return roleOf(room, u) !== "thief"; }).map(function (u) { return seatOf(room, u); });
    var victim = 0;
    if (sc.lockNight !== d && targets.length) {
      var picks = thieves.map(function (u) { return acts[u] && acts[u].target; }).filter(function (s) { return targets.indexOf(s) >= 0; });
      if (!picks.length) victim = pick(targets);
      else if (picks.every(function (s) { return s === picks[0]; })) victim = picks[0];
      else victim = pick(picks);
    }
    var rec = { victim: victim, lock: sc.lockNight === d }, gs = guardTarget(room, d, alive);
    if (victim && gs === victim) { rec.saved = true; victim = 0; rec.victim = 0; }
    var after = alive.slice();
    if (victim && livesOf(room, uidOfSeat(room, victim)) > 1) {
      var bu = uidOfSeat(room, victim);
      up["players/" + bu + "/lives"] = livesOf(room, bu) - 1;
      rec.bitten = victim; rec.victim = 0; victim = 0;
      rec.trace = traceOf(room, D, after);
    }
    if (victim) {
      var vu = uidOfSeat(room, victim);
      up["players/" + vu + "/alive"] = false;
      after = alive.filter(function (u) { return u !== vu; });
    }
    var win = judge(room, after);
    if (victim && !win) rec.trace = traceOf(room, D, after);
    if (d === 1 && sc.cctv && !win) rec.cctv = cctvClue(room, D, after);
    up["public/days/" + d + "/night"] = rec;
    up["meta/status"] = "morning"; up["meta/deadline"] = now + SEC.morning * 1000; up["meta/pendingWin"] = win || null;
    return up;
  }
  // 지킴이가 지킨 자리. 이틀 연속 같은 사람은 못 지킨다(규칙 위반이면 무효).
  function livesOf(room, u) { var l = (players(room)[u] || {}).lives; return typeof l === "number" ? l : 1; }
  function guardTarget(room, d, alive) {
    var acts = room.actions || {};
    var gu = alive.filter(function (u) { return roleOf(room, u) === "guard"; })[0];
    if (!gu) return 0;
    var t = ((acts[d] || {})[gu] || {}).target || 0, prev = ((acts[d - 1] || {})[gu] || {}).target || 0;
    return t && t !== prev ? t : 0;
  }
  function tally(room, now) {
    var m = room.meta, d = m.day, r = m.round || 1, votes = (((room.votes || {})[d]) || {})[r] || {}, alive = aliveUids(room), cand = m.candidates || alive.map(function (u) { return seatOf(room, u); });
    var count = {};
    alive.forEach(function (u) { var v = votes[u]; if (v && cand.indexOf(v) >= 0) count[v] = (count[v] || 0) + 1; });
    var max = 0; Object.keys(count).forEach(function (k) { if (count[k] > max) max = count[k]; });
    var top = Object.keys(count).filter(function (k) { return count[k] === max && max > 0; }).map(Number).sort(function (a, b) { return a - b; });
    var up = {};
    if (top.length > 1 && r === 1) {
      up["meta/round"] = 2; up["meta/candidates"] = top; up["meta/deadline"] = now + SEC.vote * 1000;
      return up;
    }
    var exiled = top.length === 1 ? top[0] : 0, after = alive;
    var rec = { exiled: exiled, tie: top.length > 1, rounds: r };
    if (exiled && livesOf(room, uidOfSeat(room, exiled)) > 1) {
      var wu = uidOfSeat(room, exiled);
      up["players/" + wu + "/lives"] = livesOf(room, wu) - 1;
      rec.warned = exiled; rec.exiled = 0; exiled = 0;
    }
    if (exiled) {
      var eu = uidOfSeat(room, exiled);
      up["players/" + eu + "/alive"] = false; rec.role = roleOf(room, eu);
      after = alive.filter(function (u) { return u !== eu; });
    }
    up["public/days/" + d + "/vote"] = rec;
    up["meta/status"] = "verdict"; up["meta/deadline"] = now + SEC.verdict * 1000; up["meta/pendingWin"] = judge(room, after) || null; up["meta/candidates"] = null;
    return up;
  }
  function endGame(room, win) {
    var up = { "meta/status": "end", "meta/winner": win, "meta/deadline": null }, roles = {};
    seated(room).forEach(function (u) { roles[seatOf(room, u)] = roleOf(room, u); });
    up["public/final"] = { winner: win, roles: roles };
    return up;
  }
  function setPhase(status, now, extra) {
    var up = { "meta/status": status, "meta/deadline": now + SEC[status] * 1000 };
    if (extra) Object.keys(extra).forEach(function (k) { up[k] = extra[k]; });
    return up;
  }

  // ---------- 유령의 한마디 ----------
  // 탈락한 (도둑이 아닌) 사람이 한 판에 한 번 고르는 단서. 늘 참인 단서를 심판이 만들어 공개한다.
  var GHOST = { parity: "도둑 자리가 홀수인지 짝수인지", clear: "도둑이 아닌 사람 한 명", pair: "도둑이 숨은 두 자리 후보" };
  function ghostClue(room, D, type, aliveList) {
    var seats = aliveList.map(function (u) { return seatOf(room, u); });
    var thieves = seats.filter(function (s) { return roleOfSeat(room, s) === "thief"; }), innocents = seats.filter(function (s) { return roleOfSeat(room, s) !== "thief"; });
    if (!thieves.length) return "";
    var t = pick(thieves), who = thieves.length > 1 ? "도둑 중 한 명은" : "도둑은";
    if (type === "clear" && innocents.length) return fill(D.smell.notThief, { a: pick(innocents) });
    if (type === "pair" && innocents.length) { var pr = [t, pick(innocents)].sort(function (a, b) { return a - b; }); return fill(D.smell.pair, { who: who, a: pr[0], b: pr[1] }); }
    return fill(D.smell.parity, { who: who, p: t % 2 ? "홀수" : "짝수" });
  }
  var DAYTIME = { morning: 1, talk: 1, vote: 1, verdict: 1 };
  function canGhost(room, u) {
    var m = room.meta || {}, p = players(room)[u] || {};
    return !!((m.opts || {}).ghost) && p.seat && p.alive === false && !p.left && roleOf(room, u) !== "thief";
  }
  function ghostUpkeep(room, D) {
    var m = room.meta, up = {}, req = room.ghost || {}, done = ((room["public"] || {}).ghost) || {};
    if (!DAYTIME[m.status]) return up;
    Object.keys(req).forEach(function (u) {
      if (done[u] || !canGhost(room, u)) return;
      var txt = ghostClue(room, D, (req[u] || {}).type, aliveUids(room));
      if (txt) up["public/ghost/" + u] = { seat: seatOf(room, u), day: m.day, text: txt };
    });
    return up;
  }

  // 심판 폰이 주기적으로 부르는 함수. 바꿀 것이 없으면 null.
  function step(room, D, now) {
    var g = ghostUpkeep(room, D), up = stepPhase(room, D, now);
    if (!Object.keys(g).length) return up;
    if (up) Object.keys(up).forEach(function (k) { g[k] = up[k]; });
    return g;
  }
  function stepPhase(room, D, now) {
    var m = room.meta;
    if (!m || !m.status || m.status === "lobby" || m.status === "end") return null;
    var key = phaseKey(m), alive = aliveUids(room), p = players(room);
    var allReady = alive.length > 0 && alive.every(function (u) { return p[u].ready === key; });
    var late = !!m.deadline && now >= m.deadline;
    switch (m.status) {
      case "role": return (allReady || late) ? enterNight(room, D, 1, now) : null;
      case "night": {
        var up = nightUpkeep(room, D);
        if (allReady || late) { var r = resolveNight(room, D, now); Object.keys(r).forEach(function (k) { up[k] = r[k]; }); }
        return Object.keys(up).length ? up : null;
      }
      case "morning":
        if (!(allReady || late)) return null;
        return m.pendingWin ? endGame(room, m.pendingWin) : setPhase("talk", now);
      case "talk": return (allReady || late) ? setPhase("vote", now, { "meta/round": 1, "meta/candidates": null }) : null;
      case "vote": {
        var votes = (((room.votes || {})[m.day]) || {})[m.round || 1] || {};
        var allVoted = alive.every(function (u) { return votes[u] !== undefined && votes[u] !== null; });
        return (allVoted || late) ? tally(room, now) : null;
      }
      case "verdict":
        if (!(allReady || late)) return null;
        return m.pendingWin ? endGame(room, m.pendingWin) : enterNight(room, D, m.day + 1, now);
    }
    return null;
  }

  // ---------- 판 기록 (4단계: 전적·다시보기) ----------
  // 이름을 Firebase 키로 쓸 수 있게 바꾼다 (. # $ [ ] / 는 못 씀)
  function statKey(name) { return String(name || "이름없음").trim().replace(/[.#$\[\]\/]/g, "_").slice(0, 20) || "이름없음"; }
  function buildRecord(room, D, win, now) {
    var m = room.meta || {}, sc = scene(room), p = players(room), acts = room.actions || {}, priv = room["private"] || {};
    var pdays = ((room["public"] || {}).days) || {}, votes = room.votes || {};
    var seats = {}, stats = {};
    seated(room).forEach(function (u) {
      var s = seatOf(room, u), r = roleOf(room, u), nm = p[u].name || (s + "번");
      seats[s] = { name: nm, role: r, alive: p[u].alive === true, left: !!p[u].left };
      var k = statKey(nm), won = (r === "thief") === (win === "thief");
      var st = stats[k] || (stats[k] = { name: nm, games: 0, wins: 0, thief: 0, thiefWins: 0, caught: 0, detectHits: 0, saves: 0, survived: 0 });
      st.games++; if (won) st.wins++; if (r === "thief") { st.thief++; if (won) st.thiefWins++; } if (p[u].alive === true) st.survived++;
    });
    function stOf(u) { return stats[statKey(p[u].name || (seatOf(room, u) + "번"))]; }
    var days = {};
    for (var d = 1; d <= (m.day || 0); d++) {
      var pn = (pdays[d] || {}).night, pv = (pdays[d] || {}).vote, a = acts[d] || {};
      if (!pn && !pv) continue;
      var day = {};
      if (pn) {
        var night = { victim: pn.victim || 0, bitten: pn.bitten || 0, saved: !!pn.saved, lock: !!pn.lock, trace: pn.trace || "", cctv: pn.cctv || "", thief: {}, check: null, guard: null, smell: "" };
        Object.keys(a).forEach(function (u) {
          var r = roleOf(room, u), s = seatOf(room, u), t = (a[u] || {}).target || 0;
          if (!t || !s) return;
          if (r === "thief") night.thief[s] = t;
          if (r === "detective" && !(sc.event && sc.event.id === "blackout" && d === 1)) {
            var hit = roleOfSeat(room, t) === "thief";
            night.check = { seat: s, target: t, thief: hit };
            if (hit) stOf(u).detectHits++;
          }
          if (r === "guard") { night.guard = { seat: s, target: t }; if (pn.saved) stOf(u).saves++; }
        });
        Object.keys(priv).forEach(function (u) { var c = ((priv[u] || {}).smell || {})[d]; if (c) night.smell = c; });
        day.night = night;
      }
      if (pv) {
        var rounds = {}, vd = votes[d] || {};
        Object.keys(vd).forEach(function (r) {
          rounds[r] = {};
          Object.keys(vd[r] || {}).forEach(function (u) { var s = seatOf(room, u); if (s) rounds[r][s] = vd[r][u] || 0; });
        });
        day.vote = { exiled: pv.exiled || 0, warned: pv.warned || 0, role: pv.role || "", tie: !!pv.tie, rounds: rounds };
        if (pv.exiled && pv.role === "thief") {
          var fin = vd[pv.rounds || 1] || {};
          Object.keys(fin).forEach(function (u) { if (fin[u] === pv.exiled && roleOf(room, u) !== "thief" && stOf(u)) stOf(u).caught++; });
        }
      }
      var gh = Object.values(((room["public"] || {}).ghost) || {}).filter(function (x) { return x.day === d; });
      if (gh.length) day.ghosts = gh.map(function (x) { return { seat: x.seat, text: x.text }; });
      days[d] = day;
    }
    var ch = sc.chapter || null;
    return {
      id: String(m.startedAt || now) + "-" + (room.code || ""),
      history: {
        at: now, startedAt: m.startedAt || now, n: sc.n || Object.keys(seats).length, winner: win,
        place: (sc.place || {}).name || "", situation: sc.situation || "", event: sc.event ? sc.event.name : "",
        chapter: ch ? { id: ch.id, title: ch.title, season: ch.season } : null,
        seats: seats, days: days
      },
      stats: stats,
      chapter: ch ? { id: ch.id, town: win === "town" } : null
    };
  }

  // 심판 정하기: 지금 심판이 접속해 있지 않으면, 가장 먼저 들어온 접속자가 이어받는다
  function electReferee(room) {
    var m = room.meta || {}, p = players(room);
    if (m.host && p[m.host] && p[m.host].online === true) return m.host;
    var on = Object.keys(p).filter(function (u) { return p[u].online === true; }).sort(function (a, b) { return (p[a].joinedAt || 0) - (p[b].joinedAt || 0); });
    return on[0] || m.host;
  }

  root.MafiaCore = {
    ROLES: ROLES, SEC: SEC, RNAME: RNAME, setRandom: setRandom,
    phaseKey: phaseKey, aliveUids: aliveUids, uidOfSeat: uidOfSeat, seatOf: seatOf, roleOf: roleOf,
    canStart: canStart, startGame: startGame, resetRoom: resetRoom, step: step, electReferee: electReferee, judge: judge,
    allChapters: allChapters, findChapter: findChapter, unlockedChapters: unlockedChapters, nextChapter: nextChapter,
    buildRecord: buildRecord, statKey: statKey, GHOST: GHOST, canGhost: canGhost
  };
})(typeof window !== "undefined" ? window : globalThis);

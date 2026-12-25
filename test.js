// Kural testleri: node test.js
"use strict";
const assert = require("node:assert/strict");
const R = require("./rules.js");

const fresh = () => R.newGame(["A", "B"], [false, false]);
const shoot = zone => ({ type: "shoot", zone });
const dive = zone => ({ type: "dive", zone });

// Şut sonucu
assert.equal(R.outcome(0, 0), "save");
assert.equal(R.outcome(0, 3), "goal");

// Seçim sırası fark etmez, rakibin seçimi görünmez
let S = fresh();
R.act(S, 1, dive(0));
assert.equal(R.viewFor(S, 0).dive, undefined);
assert.deepEqual(R.viewFor(S, 0).waiting, [0]);
R.act(S, 0, shoot(5));
assert.deepEqual(S.kicks, [[true], []]);
assert.equal(S.kicker, 1);

// Geçersiz hamleler
S = fresh();
assert.throws(() => R.act(S, 1, shoot(0)));
assert.throws(() => R.act(S, 0, dive(0)));
assert.throws(() => R.act(S, 0, shoot(6)));
R.act(S, 0, shoot(0));
assert.throws(() => R.act(S, 0, shoot(1)));

// Maç bitişi
const k = text => [...text].map(c => c === "1");
assert.equal(R.decide([k("111"), k("000")]), 0);             // yetişilemez
assert.equal(R.decide([k("11"), k("00")]), null);
assert.equal(R.decide([k("11111"), k("11111")]), null);
assert.equal(R.decide([k("111111"), k("11111")]), null);     // seride rakip henüz vurmadı
assert.equal(R.decide([k("111111"), k("111110")]), 0);

// Bilgisayarlar kendi aralarında: her maç bitiyor mu?
const wins = [0, 0];
let goals = 0, total = 0;
for (let g = 0; g < 3000; g++) {
  const G = R.newGame(["A", "B"], [true, true], [0, 0], g);
  let moves = 0;
  while (G.phase === "play") {
    const seat = R.pending(G)[0];
    R.act(G, seat, R.botMove(G, seat));
    assert.ok(++moves < 1000, "maç takıldı");
  }
  wins[G.winner]++;
  total += G.kicks.flat().length;
  goals += G.kicks.flat().filter(Boolean).length;
}
console.log(`Tüm testler geçti. Gol oranı %${Math.round(100 * goals / total)}, kazanma dağılımı ${wins.join("/")}`);

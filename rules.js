// Penaltı kuralları ve bilgisayar oyuncusu. Arayüzden bağımsızdır.
"use strict";

// Yalnızca ad ve forma renkleri (arma yok): [ad, ana renk, ikinci renk]
const TEAMS = [
  ["Galatasaray", "#a90432", "#fdb912"],
  ["Fenerbahçe", "#0a2a6b", "#ffed00"],
  ["Beşiktaş", "#111111", "#f4f4f4"],
  ["Trabzonspor", "#7a1538", "#57b7e6"],
  ["Başakşehir", "#f26522", "#14264b"],
  ["Göztepe", "#d9141e", "#ffd400"],
  ["Samsunspor", "#d50f25", "#f4f4f4"],
  ["Bursaspor", "#00923f", "#f4f4f4"],
  ["Türkiye", "#e30a17", "#ffffff"],
  ["Almanya", "#f4f4f4", "#111111"],
  ["Arjantin", "#75aadb", "#ffffff"],
  ["Brezilya", "#ffdf00", "#009b3a"],
  ["Fransa", "#1f3a93", "#ffffff"],
  ["İspanya", "#c60b1e", "#ffc400"],
  ["Real Madrid", "#fafafa", "#c8a85a"],
  ["Barcelona", "#a50044", "#004d98"],
  ["Liverpool", "#c8102e", "#00b2a9"],
  ["Manchester City", "#6cabdd", "#1c2c5b"],
  ["Bayern Münih", "#dc052d", "#ffffff"]
];

// Kale 6 bölge: 0-2 üst (sol, orta, sağ), 3-5 alt
const ZONES = 6;
const ROUNDS = 5;
const WEAK = 40;          // bunun altı zayıf şut: doğru tarafa atlayan kaleci tutar
const LIMIT_HIGH = 85;    // üst köşede bunun üstü auta gider
const LIMIT_LOW = 93;     // alt köşede bunun üstü auta gider

const validZone = z => Number.isInteger(z) && z >= 0 && z < ZONES;
const validTeam = t => Number.isInteger(t) && t >= 0 && t < TEAMS.length;

function outcome(shot, dive) {
  if (shot.power > (shot.zone < 3 ? LIMIT_HIGH : LIMIT_LOW)) return "miss";
  if (shot.power < WEAK) return shot.zone % 3 === dive % 3 ? "save" : "goal";
  return shot.zone === dive ? "save" : "goal";
}

function newGame(names, teams, bots, wins = [0, 0], game = 0) {
  return {
    names, teams, bots, wins: [...wins], game,
    kicker: game % 2,        // her maçta ilk vuran değişir
    kicks: [[], []],         // true = gol
    shot: null,              // vuranın gizli seçimi
    dive: null,              // kalecinin gizli seçimi
    event: { n: 0, text: "", kick: null },
    phase: "play",
    winner: null
  };
}

const goals = kicks => kicks.filter(Boolean).length;

// Maç bittiyse kazananın koltuğu, sürüyorsa null
function decide(kicks) {
  const [a, b] = kicks.map(goals);
  const [n, m] = kicks.map(k => k.length);
  if (n <= ROUNDS && m <= ROUNDS) {
    if (a > b + (ROUNDS - m)) return 0;
    if (b > a + (ROUNDS - n)) return 1;
    return null;
  }
  // Seri penaltılar: ikisi de vurunca fark varsa biter
  return n === m && a !== b ? (a > b ? 0 : 1) : null;
}

function act(S, seat, action) {
  if (S.phase !== "play") throw new Error("Maç bitti");
  if (action.type === "shoot") {
    if (seat !== S.kicker) throw new Error("Vuruş sırası sende değil");
    if (S.shot) throw new Error("Şutunu zaten seçtin");
    const { zone, power } = action;
    if (!validZone(zone) || !Number.isFinite(power) || power < 0 || power > 100) throw new Error("Geçersiz şut");
    S.shot = { zone, power };
  } else if (action.type === "dive") {
    if (seat !== 1 - S.kicker) throw new Error("Kaleci sen değilsin");
    if (S.dive !== null) throw new Error("Köşeni zaten seçtin");
    if (!validZone(action.zone)) throw new Error("Geçersiz köşe");
    S.dive = action.zone;
  } else throw new Error("Geçersiz hamle");

  if (S.shot && S.dive !== null) resolve(S);
}

const TEXT = { goal: "GOOOL!", save: "Kurtardı!", miss: "Auta!" };

function resolve(S) {
  const kicker = S.kicker, result = outcome(S.shot, S.dive);
  S.kicks[kicker].push(result === "goal");
  S.event = {
    n: S.event.n + 1,
    text: TEXT[result],
    kick: { kicker, zone: S.shot.zone, dive: S.dive, result }
  };
  S.shot = null;
  S.dive = null;
  const winner = decide(S.kicks);
  if (winner === null) S.kicker = 1 - kicker;
  else {
    S.phase = "gameEnd";
    S.winner = winner;
    S.wins[winner]++;
  }
}

// Hamle beklenen koltuklar, önce vuran
function pending(S) {
  if (S.phase !== "play") return [];
  const seats = [];
  if (!S.shot) seats.push(S.kicker);
  if (S.dive === null) seats.push(1 - S.kicker);
  return seats;
}

// Rakibin gizli seçimi görünüme girmez, yalnızca seçip seçmediği
function viewFor(S, seat) {
  const { shot, dive, ...open } = S;
  return { ...open, seat, shotReady: !!shot, waiting: pending(S) };
}

// Bilgisayar rakibin seçimine bakmaz
function botMove(S, seat, random = Math.random) {
  const zone = Math.floor(random() * ZONES);
  if (seat !== S.kicker) return { type: "dive", zone };
  const r = random();
  const power = r < .06 ? 95 : r < .12 ? 30 : 50 + Math.floor(random() * 34);
  return { type: "shoot", zone, power };
}

if (typeof module !== "undefined")
  module.exports = { TEAMS, ROUNDS, validTeam, outcome, newGame, decide, act, pending, viewFor, botMove };

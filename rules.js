// Penaltı kuralları ve bilgisayar oyuncusu. Arayüzden bağımsızdır.
"use strict";

// Kale 6 bölge: 0-2 üst (sol, orta, sağ), 3-5 alt
const ZONES = 6;
const ROUNDS = 5;

const validZone = z => Number.isInteger(z) && z >= 0 && z < ZONES;

// Kaleci doğru köşeye atlarsa kurtarır
const outcome = (zone, dive) => (zone === dive ? "save" : "goal");

function newGame(names, bots, wins = [0, 0], game = 0) {
  return {
    names, bots, wins: [...wins], game,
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
    if (!validZone(action.zone)) throw new Error("Geçersiz şut");
    S.shot = { zone: action.zone };
  } else if (action.type === "dive") {
    if (seat !== 1 - S.kicker) throw new Error("Kaleci sen değilsin");
    if (S.dive !== null) throw new Error("Köşeni zaten seçtin");
    if (!validZone(action.zone)) throw new Error("Geçersiz köşe");
    S.dive = action.zone;
  } else throw new Error("Geçersiz hamle");

  if (S.shot && S.dive !== null) resolve(S);
}

const TEXT = { goal: "GOOOL!", save: "KURTARDI!" };

function resolve(S) {
  const kicker = S.kicker, result = outcome(S.shot.zone, S.dive);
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
  return { type: seat === S.kicker ? "shoot" : "dive", zone };
}

if (typeof module !== "undefined")
  module.exports = { ROUNDS, outcome, newGame, decide, act, pending, viewFor, botMove };

// Arayüz. Kurallar rules.js, online kısım online.js dosyasında.
"use strict";

const $ = id => document.getElementById(id);
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
const store = {
  get(key) { try { return localStorage.getItem(key); } catch (e) { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch (e) { /* depolama kapalı olabilir */ } }
};
const SVG = "http://www.w3.org/2000/svg";
const svg = (tag, attributes) => {
  const node = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
};

let S = null;          // maçın tamamı: aynı cihazda ve oda kurucusunda dolu
let V = null;          // ekrandaki oyuncunun gördüğü kısım
let net = null;        // online oturum, bkz. online.js
let shared = false;    // iki kişi aynı telefonda
let animating = false;
let revealed = true;   // top kaleye vardı mı: sonuç tabelaya o zaman yazılır
let animTimers = [];
let running = [];      // çalan animasyonlar
let ready = null;      // aynı telefonda "Hazırım" diyen koltuk
let sent = null;       // kurucuya gönderilip henüz yanıtı gelmeyen hamlenin atış numarası

const SEAT_COLORS = ["#ef4444", "#3b82f6"];
const isHost = () => !net || net.host;

function show(screen) {
  for (const id of ["menu", "lobby", "game"]) $(id).classList.toggle("hidden", id !== screen);
}

function toast(message) {
  $("toast").textContent = message;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { $("toast").textContent = ""; }, 3500);
}

const playerName = () => $("name").value.trim().slice(0, 12) || "Oyuncu";

// ---------- hamle akışı ----------

function startLocal(two) {
  shared = two;
  S = newGame([playerName(), two ? "2. Oyuncu" : "Bilgisayar"], [false, !two]);
  resetScreen();
  show("game");
  publish();
}

// Aynı cihazdayken ekran, sıradaki hamleyi yapacak kişiye göredir (önce vuran)
function localSeat() {
  return shared && S.phase === "play" ? pending(S)[0] : 0;
}

// Durum değişince: bilgisayarın hamlesini yap, ekranı yenile, online ise gönder
function publish() {
  for (const seat of pending(S)) if (S.bots[seat]) act(S, seat, botMove(S, seat));
  update(viewFor(S, localSeat()));
  if (net) sendViews();
}

function dispatch(action) {
  if (!V) return;
  if (!isHost()) {
    sent = V.event.n;
    sendAction(action);
    return render();
  }
  try {
    act(S, V.seat, action);
  } catch (e) {
    return toast(e.message);
  }
  publish();
}

function update(view) {
  const before = V;
  V = view;
  if (V.error) sent = null;
  if (before && V.event.kick && before.event.n !== V.event.n) animate(V.event.kick);
  render();
}

// ---------- saha ----------

// Kale ve köşelerin ortası (viewBox 360x390)
const GOAL = { x: 50, y: 112, w: 260, h: 130 };
const SPOT = { x: 180, y: 330 };
const KEEPER = { x: 180, y: 207 };
const zonePoint = zone => ({
  x: GOAL.x + GOAL.w / 6 + (GOAL.w / 3) * (zone % 3),
  y: GOAL.y + GOAL.h / 4 + (GOAL.h / 2) * (zone < 3 ? 0 : 1)
});

function buildScene() {
  // Tribün: sıra sıra renkli seyirciler
  const colors = ["#f87171", "#fbbf24", "#60a5fa", "#e2e8f0", "#a78bfa", "#34d399"];
  const crowd = $("crowd");
  for (let row = 0; row < 6; row++) {
    for (let x = 4 + (row % 2) * 4; x < 360; x += 8) {
      const dot = svg("circle", { cx: x + Math.random() * 2, cy: 30 + row * 11, r: 3.4, class: "crowd-dot" });
      dot.style.setProperty("--k", colors[Math.floor(Math.random() * colors.length)]);
      dot.style.setProperty("--d", (Math.random() * 0.3).toFixed(2) + "s");
      dot.style.opacity = 0.55 + row * 0.07;
      crowd.append(dot);
    }
  }
  for (const light of document.querySelectorAll("#pitch circle[fill='url(#light)']")) light.classList.add("flicker");

  // Reklam panoları
  const boards = $("boards"), tones = ["#1d4ed8", "#be123c", "#15803d", "#a16207"];
  for (let i = 0; i < 6; i++) {
    boards.append(svg("rect", { x: i * 60, y: 92, width: 60, height: 15, fill: tones[i % tones.length] }));
    const label = svg("text", { x: i * 60 + 30, y: 103, "text-anchor": "middle", "font-size": 9, "font-weight": 800, fill: "#fff", "fill-opacity": 0.85 });
    label.textContent = "PENALTI";
    boards.append(label);
  }

  // Çim şeritleri, uzaklaştıkça incelir
  let y = 106, height = 14, shade = false;
  while (y < 390) {
    if (shade) $("bands").append(svg("rect", { x: 0, y, width: 360, height, fill: "#000", "fill-opacity": 0.07 }));
    y += height; height *= 1.18; shade = !shade;
  }

  // Köşeler: şu an vuran ya da kaleci için tıklanır
  for (let zone = 0; zone < 6; zone++) {
    const { x, y: cy } = zonePoint(zone);
    const rect = svg("rect", {
      class: "zone", x: x - GOAL.w / 6 + 3, y: cy - GOAL.h / 4 + 3, width: GOAL.w / 3 - 6, height: GOAL.h / 2 - 6, rx: 8,
      tabindex: 0, role: "button", "data-zone": zone,
      "aria-label": `${zone < 3 ? "Üst" : "Alt"} ${["sol", "orta", "sağ"][zone % 3]}`
    });
    rect.addEventListener("click", () => pickZone(zone));
    rect.addEventListener("keydown", e => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      pickZone(zone);
    });
    const icon = svg("text", { class: "zone-icon", x, y: cy });
    $("zones").append(rect, icon);
    icon.dataset.zone = zone;
  }
}

const later = (fn, ms) => animTimers.push(setTimeout(fn, ms));

function play(node, frames, options) {
  const animation = node.animate(frames, { fill: "forwards", ...options });
  running.push(animation);
  return animation;
}

function resetPitch() {
  for (const t of animTimers) clearTimeout(t);
  animTimers = [];
  for (const a of running) a.cancel();
  running = [];
  $("banner").style.opacity = 0;
  $("crowd").classList.remove("cheer");
  $("fx").replaceChildren();
}

// Vuruş: vuran koşar, top köşeye gider, kaleci atlar, sonra sonuç
function animate(kick) {
  resetPitch();
  ready = sent = null;
  animating = true;
  revealed = false;

  const to = zonePoint(kick.zone), keeperTo = zonePoint(kick.dive);
  const dx = to.x - SPOT.x, dy = to.y - SPOT.y, goal = kick.result === "goal";
  const side = [-1, 0, 1][kick.dive % 3];

  play($("kicker"), [
    { transform: "translate(0,0)" },
    { transform: "translate(26px,-10px)", offset: 0.6 },
    { transform: "translate(34px,-14px) rotate(8deg)" }
  ], { duration: 420, easing: "ease-in" });

  // Top: ilk 0.55'te kaleye varır, sonra ya filelere düşer ya kaleciden döner
  const out = goal ? { x: dx, y: dy + 22 } : { x: dx + (side || (Math.random() < .5 ? -1 : 1)) * 55, y: dy + 70 };
  play($("ball"), [
    { transform: "translate(0,0) scale(1) rotate(0)", offset: 0 },
    { transform: `translate(${dx * 0.55}px, ${dy * 0.55 - 40}px) scale(.8) rotate(360deg)`, offset: 0.3 },
    { transform: `translate(${dx}px, ${dy}px) scale(.55) rotate(720deg)`, offset: 0.55 },
    { transform: `translate(${out.x}px, ${out.y}px) scale(${goal ? .5 : .6}) rotate(900deg)`, offset: 1 }
  ], { duration: 1000, delay: 380, easing: "ease-out" });

  // Kaleci: topun çıkışından hemen sonra atlar
  const lying = side * 68;
  const lift = kick.dive < 3 ? -4 : 6;
  play($("keeper"), [
    { transform: "translate(0,0) rotate(0)" },
    { transform: `translate(${keeperTo.x - KEEPER.x}px, ${keeperTo.y - KEEPER.y + lift}px) rotate(${lying}deg)` }
  ], { duration: 480, delay: 430, easing: "cubic-bezier(.2,.8,.3,1)" });

  later(() => reveal(kick, to), 380 + 550);
  later(() => {
    animating = false;
    resetPitch();
    render();
  }, 3000);
  render();
}

function reveal(kick, to) {
  revealed = true;
  const goal = kick.result === "goal";
  const banner = $("banner");
  banner.textContent = V.event.text;
  banner.className = "banner " + kick.result;
  play(banner, [
    { opacity: 0, transform: "scale(.3) rotate(-6deg)" },
    { opacity: 1, transform: "scale(1.2) rotate(2deg)", offset: .35 },
    { opacity: 1, transform: "scale(1) rotate(0)", offset: .8 },
    { opacity: 0, transform: "scale(1)" }
  ], { duration: 1700 });

  if (goal) {
    const net = $("netGroup");
    net.style.transformOrigin = `${to.x}px ${to.y}px`;
    play(net, [{ transform: "scale(1)" }, { transform: "scale(1.04,1.06)", offset: .3 }, { transform: "scale(1)" }], { duration: 600 });
    $("pitch").classList.remove("shake");
    $("pitch").getBoundingClientRect();
    $("pitch").classList.add("shake");
    confetti();
    $("crowd").classList.add("cheer");
    cheer();
  } else {
    beep(180, 0, .35);
  }
  render();
}

function confetti() {
  const colors = ["#ffe066", "#ef4444", "#3b82f6", "#22c55e", "#fff", "#f472b6"];
  for (let i = 0; i < 44; i++) {
    const piece = el("span", "confetti");
    piece.style.background = colors[i % colors.length];
    $("fx").append(piece);
    const x = (Math.random() - .5) * 360, up = 80 + Math.random() * 120, spin = (Math.random() - .5) * 900;
    piece.animate([
      { transform: "translate(0,0) rotate(0)", opacity: 1 },
      { transform: `translate(${x * .6}px, ${-up}px) rotate(${spin / 2}deg)`, opacity: 1, offset: .4 },
      { transform: `translate(${x}px, ${140 + Math.random() * 80}px) rotate(${spin}deg)`, opacity: 0 }
    ], { duration: 1500 + Math.random() * 700, easing: "ease-out" }).onfinish = () => piece.remove();
  }
}

function cheer() {
  [523, 659, 784, 1047].forEach((freq, i) => beep(freq, i * .09, .22));
}

// ---------- çizim ----------

// Bu ekrandan şu an beklenen görev: vur, atla ya da hiçbiri
function role() {
  if (!V || V.phase !== "play" || animating || sent === V.event.n || !V.waiting.includes(V.seat)) return null;
  return V.seat === V.kicker ? "shoot" : "dive";
}

function render() {
  if (!V) return;
  renderBoard();
  // Animasyon sırasında formalar atışı yapana göre kalır
  const kicker = animating ? V.event.kick.kicker : V.kicker;
  $("kicker").style.setProperty("--kit", SEAT_COLORS[kicker]);
  $("keeper").style.setProperty("--kit", SEAT_COLORS[1 - kicker]);

  const task = role();
  const covered = shared && task !== null && ready !== V.seat;
  $("handoff").classList.toggle("hidden", !covered);
  if (covered) $("handoffTitle").textContent =
    `${V.names[V.seat]}: ${task === "shoot" ? "vuruş" : "kaleye geçme"} sırası sende`;

  $("pitch").classList.toggle("aiming", task !== null && !covered);
  for (const icon of $("zones").querySelectorAll(".zone-icon")) icon.textContent = task === "dive" ? "🧤" : "⚽";

  const who = shared ? `${V.names[V.seat]}, ` : "";
  let status = "";
  if (animating) status = `${V.names[kicker]} vuruyor…`;
  else if (V.phase !== "play") status = "";
  else if (task === "shoot") status = who + "kalede bir köşe seç ve vur!";
  else if (task === "dive") status = who + (V.shotReady ? "rakip şutunu seçti, atlayacağın köşeyi seç" : "atlayacağın köşeyi seç");
  else status = "Seçimin tamam, rakip bekleniyor…";
  if (net && net.message) status = net.message;
  $("status").textContent = status.charAt(0).toLocaleUpperCase("tr") + status.slice(1);

  const taken = Math.min(V.kicks[0].length, V.kicks[1].length);
  $("round").textContent = V.phase !== "play" ? "Maç bitti"
    : taken >= ROUNDS ? `Seri penaltı · ${taken - ROUNDS + 1}. atış`
    : `Atış ${taken + 1} / ${ROUNDS}`;

  $("social").classList.toggle("hidden", !net);
  renderOver();
}

function renderBoard() {
  // Sonuç, top kaleye varana kadar tabelaya yazılmaz
  const flying = animating && !revealed ? V.event.kick.kicker : null;
  $("board").replaceChildren(...[0, 1].map(seat => {
    const kicks = flying === seat ? V.kicks[seat].slice(0, -1) : V.kicks[seat];
    const shooting = V.phase === "play" && !(animating && !revealed) && V.kicker === seat;
    const row = el("div", "row" + (shooting ? " active" : ""));
    row.style.setProperty("--c", SEAT_COLORS[seat]);

    const who = el("div", "who");
    who.append(el("strong", "", (seat === V.seat && !shared ? V.names[seat] + " (sen)" : V.names[seat])),
      el("small", "", (V.bots[seat] ? "🤖 bilgisayar · " : "") + (V.phase === "play" ? (V.kicker === seat ? "⚽ vuruyor" : "🧤 kalede") : "")));

    const pills = el("div", "pills");
    const total = Math.max(ROUNDS, kicks.length + (shooting ? 1 : 0));
    for (let i = 0; i < total; i++) {
      const pill = el("span", "pill" + (i < kicks.length ? (kicks[i] ? " goal" : " no") : shooting && i === kicks.length ? " next" : ""));
      pill.textContent = i < kicks.length ? (kicks[i] ? "✓" : "✗") : "";
      pills.append(pill);
    }
    row.append(el("span", "chip"), who, pills, el("span", "score", String(kicks.filter(Boolean).length)));

    // Kurucu, oyundan düşen rakibin yerine bilgisayarı oturtabilir
    if (net && net.host && seat !== V.seat) {
      const toggle = el("button", "btn ghost bot", V.bots[seat] ? "Geri ver" : "Bota devret");
      toggle.addEventListener("click", () => { S.bots[seat] = !S.bots[seat]; publish(); });
      row.append(toggle);
    }
    return row;
  }));
}

function renderOver() {
  const over = V.phase !== "play" && !animating;
  $("over").classList.toggle("hidden", !over);
  if (!over) return;
  const score = V.kicks.map(k => k.filter(Boolean).length);
  $("overTitle").textContent = `🏆 ${V.names[V.winner]} kazandı!`;
  $("overText").textContent = `${score[0]} - ${score[1]}`;
  $("series").textContent = `Seri: ${V.names[0]} ${V.wins[0]} - ${V.wins[1]} ${V.names[1]}`;
  $("again").classList.toggle("hidden", !isHost());
}

// ---------- ses ----------

let audio = null;
let muted = store.get("muted") === "1";

function beep(freq, delay = 0, length = .25) {
  if (muted || !audio) return;
  const osc = audio.createOscillator(), gain = audio.createGain(), at = audio.currentTime + delay;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(.2, at);
  gain.gain.exponentialRampToValueAtTime(.001, at + length);
  osc.connect(gain).connect(audio.destination);
  osc.start(at);
  osc.stop(at + length);
}

// Tarayıcılar sesi ancak kullanıcı ekrana dokunduktan sonra açar
document.addEventListener("pointerdown", () => {
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) return;
  if (!audio) audio = new Context();
  if (audio.state !== "running") audio.resume();
});

const showMuted = () => { $("mute").textContent = muted ? "🔇" : "🔊"; };

// ---------- düğmeler ----------

function resetScreen() {
  resetPitch();
  animating = false;
  revealed = true;
  ready = sent = null;
  V = null;
}

function showMenu() {
  disconnect();
  resetScreen();
  S = null;
  shared = false;
  $("over").classList.add("hidden");
  $("handoff").classList.add("hidden");
  show("menu");
}

function pickZone(zone) {
  const task = role();
  if (task) dispatch({ type: task === "dive" ? "dive" : "shoot", zone });
}

buildScene();
$("name").value = store.get("name") || "";
$("name").addEventListener("change", () => store.set("name", $("name").value));
$("playLocal").addEventListener("click", () => startLocal(false));
$("playTwo").addEventListener("click", () => startLocal(true));
$("ready").addEventListener("click", () => { ready = V.seat; render(); });
$("again").addEventListener("click", () => {
  S = newGame(S.names, S.bots, S.wins, S.game + 1);
  resetScreen();
  publish();
});
$("toMenu").addEventListener("click", showMenu);
$("overMenu").addEventListener("click", showMenu);
$("leaveLobby").addEventListener("click", showMenu);
for (const id of ["rulesButton", "menuRules"])
  $(id).addEventListener("click", () => $("rules").classList.remove("hidden"));
$("closeRules").addEventListener("click", () => $("rules").classList.add("hidden"));
$("mute").addEventListener("click", () => {
  muted = !muted;
  store.set("muted", muted ? "1" : "0");
  showMuted();
});
showMuted();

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

let S = null;          // maçın tamamı: aynı cihazda ve oda kurucusunda dolu
let V = null;          // ekrandaki oyuncunun gördüğü kısım
let net = null;        // online oturum, bkz. online.js
let shared = false;    // iki kişi aynı telefonda
let aim = null;        // vuranın seçtiği köşe
let power = 0;
let powerFrame = null;
let animating = false;
let animTimer = null;
let ready = null;      // aynı telefonda "Hazırım" diyen koltuk
let sent = null;       // kurucuya gönderilip henüz yanıtı gelmeyen hamlenin atış numarası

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
const myTeam = () => Number($("team").value);
const rivalTeam = () => Number($("rivalTeam").value);

function setTeam(value) {
  $("team").value = $("lobbyTeam").value = value;
  store.set("team", value);
}

// ---------- hamle akışı ----------

function startLocal(two) {
  shared = two;
  S = newGame(
    [playerName(), two ? "2. Oyuncu" : "Bilgisayar"],
    [myTeam(), rivalTeam()],
    [false, !two]
  );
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
  else if (!animating) resetPitch();
  render();
}

// ---------- saha ----------

// Köşenin ortası (viewBox 300x240)
const zonePoint = zone => ({ x: 70 + 80 * (zone % 3), y: zone < 3 ? 57 : 115 });

function animate(kick) {
  clearTimeout(animTimer);
  stopPower();
  resetPitch();
  aim = ready = sent = null;
  animating = true;

  const to = zonePoint(kick.zone);
  if (kick.result === "miss") to.y = 8;
  // Top penaltı noktasından köşeye, kaleci ortadan atladığı yere
  $("ball").style.transform = `translate(${to.x - 150}px, ${to.y - 204}px) scale(.8)`;
  const dive = zonePoint(kick.dive);
  const tilt = [-65, 0, 65][kick.dive % 3];
  const lift = tilt ? 0 : kick.dive < 3 ? 22 : 5;
  $("keeper").style.transform = `translate(${dive.x - 150}px, ${dive.y - 115 + lift}px) rotate(${tilt}deg)`;

  animTimer = setTimeout(() => {
    $("event").textContent = V.event.text;
    beep(kick.result === "goal" ? 700 : 200);
    renderBoard();
    animTimer = setTimeout(() => {
      animating = false;
      resetPitch();
      render();
    }, 1300);
  }, 600);
}

function resetPitch() {
  $("pitch").classList.add("instant");
  $("ball").style.transform = $("keeper").style.transform = "";
  $("event").textContent = "";
  $("pitch").getBoundingClientRect();   // geçişsiz yerine otursun
  $("pitch").classList.remove("instant");
}

function paint(part, team) {
  $(part + "Shirt").setAttribute("fill", TEAMS[team][1]);
  $(part + "Stripe").setAttribute("fill", TEAMS[team][2]);
}

// Güç çubuğu 0-100 arasında gidip gelir
function startPower() {
  if (powerFrame !== null) return;
  const start = performance.now();
  const step = now => {
    const t = (Math.max(0, now - start) / 900) % 2;
    power = Math.round(100 * (t < 1 ? t : 2 - t));
    $("needle").style.left = power + "%";
    powerFrame = requestAnimationFrame(step);
  };
  powerFrame = requestAnimationFrame(step);
}

function stopPower() {
  cancelAnimationFrame(powerFrame);
  powerFrame = null;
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
  paint("kicker", V.teams[kicker]);
  paint("keeper", V.teams[1 - kicker]);

  const task = role();
  const covered = shared && task !== null && ready !== V.seat;
  $("handoff").classList.toggle("hidden", !covered);
  if (covered) $("handoffTitle").textContent =
    `${V.names[V.seat]}: ${task === "shoot" ? "vuruş" : "kaleye geçme"} sırası sende`;

  $("pitch").classList.toggle("aiming", task !== null && !covered);
  for (const zone of $("zones").children)
    zone.classList.toggle("chosen", task === "shoot" && Number(zone.dataset.zone) === aim);

  const shooting = task === "shoot" && !covered && aim !== null;
  $("meter").classList.toggle("hidden", !shooting);
  $("kick").classList.toggle("hidden", !shooting);
  if (shooting) startPower(); else stopPower();

  const who = shared ? `${V.names[V.seat]}, ` : "";
  let status = V.phase === "play" ? "Rakip bekleniyor…" : "";
  if (animating) status = `${V.names[kicker]} vuruyor…`;
  else if (task === "shoot") status = who + (aim === null ? "kalede bir köşe seç" : "gücü ayarla ve vur");
  else if (task === "dive") status = who + (V.shotReady ? "rakip hazır, atlayacağın köşeyi seç" : "atlayacağın köşeyi seç");
  status = status.charAt(0).toLocaleUpperCase("tr") + status.slice(1);
  if (net && net.message) status = net.message;
  $("status").textContent = status;

  $("social").classList.toggle("hidden", !net);
  renderOver();
}

function renderBoard() {
  // Sonuç, top kaleye varana kadar tabelaya yazılmaz
  const flying = animating && !$("event").textContent ? V.event.kick.kicker : null;
  $("board").replaceChildren(...[0, 1].map(seat => {
    const kicks = flying === seat ? V.kicks[seat].slice(0, -1) : V.kicks[seat];
    const [name, main, second] = TEAMS[V.teams[seat]];
    const side = el("div", "side" + (V.phase === "play" && !animating && V.kicker === seat ? " active" : ""));
    const shirt = el("span", "shirt");
    shirt.style.background = `linear-gradient(90deg, ${main} 0 60%, ${second} 60%)`;
    // 5 atışlık daireler, seri penaltılarda son 5 atış görünür
    const shown = kicks.slice(-ROUNDS);
    const dots = el("div", "dots");
    dots.append(...Array.from({ length: ROUNDS }, (_, i) =>
      el("span", "dot" + (i < shown.length ? (shown[i] ? " goal" : " no") : ""))));
    side.append(
      shirt,
      el("strong", "", name),
      el("small", "", (V.bots[seat] ? "🤖 " : "") + V.names[seat]),
      el("span", "score", String(kicks.filter(Boolean).length)),
      dots
    );
    // Kurucu, oyundan düşen rakibin yerine bilgisayarı oturtabilir
    if (net && net.host && seat !== V.seat) {
      const toggle = el("button", "btn ghost bot", V.bots[seat] ? "Geri ver" : "Bota devret");
      toggle.addEventListener("click", () => { S.bots[seat] = !S.bots[seat]; publish(); });
      side.append(toggle);
    }
    return side;
  }));
}

function renderOver() {
  const over = V.phase !== "play" && !animating;
  $("over").classList.toggle("hidden", !over);
  if (!over) return;
  const score = V.kicks.map(k => k.filter(Boolean).length);
  $("overTitle").textContent = `Kazanan: ${TEAMS[V.teams[V.winner]][0]} 🏆`;
  $("overText").textContent = `${V.names[V.winner]} maçı ${score[V.winner]}-${score[1 - V.winner]} aldı`;
  $("series").textContent = `Seri: ${V.names[0]} ${V.wins[0]} - ${V.wins[1]} ${V.names[1]}`;
  $("again").classList.toggle("hidden", !isHost());
}

// ---------- ses ----------

let audio = null;
let muted = store.get("muted") === "1";

function beep(freq) {
  if (muted || !audio) return;
  const osc = audio.createOscillator(), gain = audio.createGain();
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(.2, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(.001, audio.currentTime + .25);
  osc.connect(gain).connect(audio.destination);
  osc.start();
  osc.stop(audio.currentTime + .25);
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
  clearTimeout(animTimer);
  stopPower();
  animating = false;
  aim = ready = sent = null;
  V = null;
  resetPitch();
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
  if (task === "dive") return dispatch({ type: "dive", zone });
  if (task !== "shoot") return;
  aim = zone;
  render();
}

for (let zone = 0; zone < 6; zone++) {
  const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  const { x, y } = zonePoint(zone);
  const attributes = {
    class: "zone", x: x - 39, y: y - 28, width: 78, height: 56, rx: 6, tabindex: 0, role: "button",
    "aria-label": `${zone < 3 ? "Üst" : "Alt"} ${["sol", "orta", "sağ"][zone % 3]}`, "data-zone": zone
  };
  for (const [key, value] of Object.entries(attributes)) rect.setAttribute(key, value);
  rect.addEventListener("click", () => pickZone(zone));
  rect.addEventListener("keydown", e => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    pickZone(zone);
  });
  $("zones").append(rect);
}

for (const id of ["team", "rivalTeam", "lobbyTeam"])
  $(id).append(...TEAMS.map(([name], i) => new Option(name, i)));
const savedTeam = (key, fallback) => {
  const value = store.get(key);
  return value !== null && validTeam(Number(value)) ? Number(value) : fallback;
};
setTeam(savedTeam("team", 0));
$("rivalTeam").value = savedTeam("rivalTeam", 1);
$("team").addEventListener("change", () => setTeam($("team").value));
$("rivalTeam").addEventListener("change", () => store.set("rivalTeam", $("rivalTeam").value));

$("name").value = store.get("name") || "";
$("name").addEventListener("change", () => store.set("name", $("name").value));
$("playLocal").addEventListener("click", () => startLocal(false));
$("playTwo").addEventListener("click", () => startLocal(true));
$("kick").addEventListener("click", () => {
  if (role() !== "shoot" || aim === null) return;
  stopPower();
  dispatch({ type: "shoot", zone: aim, power });
});
$("ready").addEventListener("click", () => { ready = V.seat; render(); });
$("again").addEventListener("click", () => {
  S = newGame(S.names, S.teams, S.bots, S.wins, S.game + 1);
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

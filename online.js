// Online oyun (Firebase Realtime Database).
// Seçimler gizli olduğu için oyunu odayı kuran tarayıcı yönetir: diğerleri hamlesini
// "actions" altına yazar, kurucu uygular ve herkese yalnızca kendi görünümünü gönderir.
// Güvenlik kuralları database.rules.json dosyasında.
"use strict";

// Bu değerler gizli değildir; korumayı veritabanı kuralları sağlar.
const firebaseConfig = {
  apiKey: "AIzaSyBX7sBCeZf1hGl-ImNF3to0KNT7RQFP7Xw",
  authDomain: "penalti-games.firebaseapp.com",
  databaseURL: "https://penalti-games-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "penalti-games",
  appId: "1:550252824683:web:c5c253c19358edb42f492e"
};

async function signIn() {
  if (!firebaseConfig.apiKey) throw new Error("Online oyun henüz ayarlanmadı");
  if (typeof firebase === "undefined") throw new Error("Firebase yüklenemedi");
  if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
  const { user } = await firebase.auth().signInAnonymously();
  return user.uid;
}

const roomRef = (code, path) => firebase.database().ref("penalti/" + code + (path ? "/" + path : ""));
const report = e => console.error(e);

function newCode() {
  const letters = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(10)), n => letters[n % letters.length]).join("");
}

function listen(session, path, event, handler) {
  const ref = path.ref || roomRef(session.code, path);
  const query = path.query || ref;
  query.on(event, handler, e => connectionError(session, e));
  session.stop.push(() => query.off(event, handler));
}

function connectionError(session, e) {
  console.error(e);
  if (net !== session) return;
  session.message = "Bağlantı hatası: " + e.message;
  $("menuError").textContent = session.message;
  $("lobbyStatus").textContent = session.message;
  render();
}

// code yoksa yeni oda kurulur, varsa o odaya girilir
async function connect(code) {
  const session = { code, host: false, uid: null, uids: [], lobby: {}, errors: [], stop: [], message: null, started: false };
  net = session;
  $("menuError").textContent = "";
  $("lobbyStatus").textContent = "Bağlanıyor…";
  $("lobbyList").replaceChildren();
  $("start").classList.add("hidden");
  $("lobbyTeam").value = myTeam();
  show("lobby");

  try {
    session.uid = await signIn();
    if (net !== session) return;   // bu arada menüye dönüldü

    if (!code) {
      session.code = newCode();
      session.host = true;
      await roomRef(session.code, "host").set(session.uid);
    } else {
      const host = (await roomRef(code, "host").once("value")).val();
      if (!host) throw new Error("Böyle bir oda yok");
      session.host = host === session.uid;
    }
    await roomRef(session.code, "lobby/" + session.uid).set({ name: playerName(), team: myTeam(), t: Date.now() });
    if (net !== session) return;
    window.history.replaceState(null, "", "?oda=" + session.code);
    $("lobbyStatus").textContent = "";

    listen(session, "lobby", "value", snap => { session.lobby = snap.val() || {}; renderLobby(); });
    startSocial(session);

    if (session.host) resume(session);
    else {
      listen(session, "started", "value", snap => { session.started = !!snap.val(); renderLobby(); });
      listen(session, "views/" + session.uid, "value", snap => {
        const data = snap.val();
        if (!data) return;
        const { error, ...view } = JSON.parse(data.j);
        if (!V) show("game");
        update(view);
        if (error && error.n !== session.lastError) {
          session.lastError = error.n;
          toast(error.text);
        }
      });
    }
  } catch (e) {
    connectionError(session, e);
  }
}

function members(session) {
  return Object.entries(session.lobby)
    .sort(([a, x], [b, y]) => (b === session.uid) - (a === session.uid) || x.t - y.t);
}

function renderLobby() {
  if (!net) return;
  const list = Object.values(net.lobby).sort((x, y) => x.t - y.t);
  $("lobbyList").replaceChildren(...list.map((p, i) =>
    el("li", "", `${p.name} · ${TEAMS[p.team]?.[0] || "?"}${i >= 2 ? " (yer yok)" : ""}`)));
  $("start").classList.toggle("hidden", !net.host || !!S);
  if (net.host) {
    $("start").disabled = list.length < 2;
    $("lobbyStatus").textContent = list.length < 2 ? "Rakip bekleniyor…" : "Rakip hazır";
  }
  if (!net.host && !V) {
    $("lobbyStatus").textContent = net.started ? "Maç başlamış, bu odada yerin yok." : "Kurucunun başlatması bekleniyor…";
  }
}

// ---------- kurucu tarafı ----------

const saveKey = session => "penalti-" + session.code;

function startOnline() {
  const session = net;
  if (!session || !session.host) return;
  const seats = members(session).slice(0, 2);   // kurucu her zaman 0. koltukta
  if (seats.length < 2) return;
  session.uids = seats.map(([uid]) => uid);
  shared = false;
  S = newGame(
    seats.map(([, p]) => p.name),
    seats.map(([, p]) => (validTeam(p.team) ? p.team : 0)),
    [false, false]
  );
  resetScreen();
  roomRef(session.code, "started").set(true).catch(report);
  hostGame(session);
}

// Kurucu sayfayı yenilerse oyun kaldığı yerden devam eder
function resume(session) {
  let saved = null;
  try { saved = JSON.parse(store.get(saveKey(session))); } catch (e) { /* kayıt bozuksa yok sayılır */ }
  if (!saved) return renderLobby();
  S = saved.S;
  session.uids = saved.uids;
  hostGame(session);
}

function hostGame(session) {
  show("game");
  const handle = snap => {
    const uid = snap.key, seat = session.uids.indexOf(uid);
    if (seat < 1 || !S) return;
    snap.ref.remove().catch(report);
    if (S.bots[seat]) S.bots[seat] = false;   // oyuncu geri döndü
    try {
      act(S, seat, JSON.parse(snap.val().j));
    } catch (e) {
      session.errors[seat] = { n: Date.now(), text: e.message };
    }
    publish();
  };
  listen(session, "actions", "child_added", handle);
  listen(session, "actions", "child_changed", handle);
  publish();
}

function sendViews() {
  if (!net || !net.host) return;
  store.set(saveKey(net), JSON.stringify({ S, uids: net.uids }));
  for (let seat = 1; seat < 2; seat++) {
    const uid = net.uids[seat];
    if (!uid) continue;
    const view = { ...viewFor(S, seat), error: net.errors[seat] };
    roomRef(net.code, "views/" + uid).set({ j: JSON.stringify(view) }).catch(report);
  }
}

// ---------- misafir tarafı ----------

function sendAction(action) {
  roomRef(net.code, "actions/" + net.uid).set({ j: JSON.stringify(action), n: Date.now() }).catch(e => {
    report(e);
    toast("Hamle gönderilemedi");
  });
}

function disconnect() {
  if (!net) return;
  // Oyun başlamadan odadan çıkan misafir, kişi sayısına dahil edilmesin
  if (!net.host && !net.started && net.uid) roomRef(net.code, "lobby/" + net.uid).remove().catch(report);
  for (const stop of net.stop) stop();
  net = null;
  invitedCode = null;
  $("menuError").textContent = "";
  $("playLocal").classList.remove("hidden");
  $("playOnline").textContent = "Arkadaşlarla online";
  window.history.replaceState(null, "", location.pathname);
}

async function invite() {
  const url = location.href;
  try {
    if (navigator.share) await navigator.share({ title: "Penaltı", url });
    else {
      await navigator.clipboard.writeText(url);
      $("lobbyStatus").textContent = "Link kopyalandı";
    }
  } catch (e) {
    if (e.name !== "AbortError") prompt("Bu linki arkadaşlarına gönder:", url);
  }
}

// ---------- sohbet ve emoji ----------

const EMOJIS = ["😂", "😎", "😱", "😡", "👏", "🥶"];
let unread = 0;
let lastEmoji = 0;

const showUnread = () => { $("unread").textContent = unread || ""; };
const nameOf = uid => net?.lobby[uid]?.name || "Oyuncu";

function floatEmoji(emoji, name) {
  const node = el("span", "float", emoji);
  node.style.left = 10 + Math.random() * 70 + "%";
  node.append(el("small", "", name));
  $("floats").append(node);
  setTimeout(() => node.remove(), 2500);
}

function startSocial(session) {
  $("messages").replaceChildren();
  unread = 0;
  showUnread();
  const opened = Date.now();

  const seen = {};   // bağlanırken duran eski emojiler gösterilmez
  let first = true;
  listen(session, "emoji", "value", snap => {
    for (const [uid, value] of Object.entries(snap.val() || {})) {
      if (!first && seen[uid] !== value.n) floatEmoji(value.e, nameOf(uid));
      seen[uid] = value.n;
    }
    first = false;
  });

  const chat = roomRef(session.code, "chat");
  listen(session, { ref: chat, query: chat.limitToLast(50) }, "child_added", snap => {
    const message = snap.val();
    $("messages").append(el("li", "", `${nameOf(message.u)}: ${message.t}`));
    $("messages").scrollTop = $("messages").scrollHeight;
    if (message.u === session.uid || Date.now() - opened < 2000) return;
    beep(880);
    if (!$("chat").open) { unread++; showUnread(); }
  });
}

for (const emoji of EMOJIS) {
  const button = el("button", "", emoji);
  button.addEventListener("click", () => {
    if (!net || Date.now() - lastEmoji < 800) return;
    lastEmoji = Date.now();
    roomRef(net.code, "emoji/" + net.uid).set({ e: emoji, n: lastEmoji }).catch(report);
  });
  $("emojis").append(button);
}

$("chatForm").addEventListener("submit", e => {
  e.preventDefault();
  const text = $("chatText").value.trim().slice(0, 200);
  if (!text || !net) return;
  $("chatText").value = "";
  roomRef(net.code, "chat").push({ u: net.uid, t: text }).catch(err => {
    report(err);
    $("chatText").value = text;
  });
});
$("chat").addEventListener("toggle", () => {
  if ($("chat").open) { unread = 0; showUnread(); }
});

let invitedCode = new URLSearchParams(location.search).get("oda");
if (!/^[a-z0-9]{10}$/.test(invitedCode || "")) invitedCode = null;

$("playOnline").addEventListener("click", () => connect(invitedCode));
$("start").addEventListener("click", startOnline);
$("lobbyTeam").addEventListener("change", () => {
  setTeam($("lobbyTeam").value);
  if (net?.uid && !net.started) roomRef(net.code, "lobby/" + net.uid + "/team").set(myTeam()).catch(report);
});
$("invite").addEventListener("click", invite);

if (invitedCode) {
  // Adını henüz yazmadıysa önce menüde yazsın
  if (store.get("name")) connect(invitedCode);
  else {
    $("menuError").textContent = "Davet edildin: adını yaz ve odaya katıl.";
    $("playLocal").classList.add("hidden");
    $("playOnline").textContent = "Odaya katıl";
  }
}

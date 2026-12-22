import { findAnswer, label } from "./match.js";
import { drawScene, resetScene, shoot, skipShot } from "./scene.js";
import {
  ROUND_SIZE, SECONDS, TIERS, WRONG_PENALTY,
  dailyQuestions, dayNumber, goals, score, shareText, total, trainingQuestions, updateStats,
} from "./game.js";
import {
  createLeague, inviteCode, joinLeague, leagueEnabled, leaveLeague, loadLeagues, newSecret, ranking, submitResult,
} from "./league.js";

const $ = (selector, root = document) => root.querySelector(selector);
const view = $("#view");
const canvas = $("#scene");
const NO_STATS = { lastDay: null, played: 0, streak: 0, best: 0 };

const store = {
  get(key, fallback) {
    try { return JSON.parse(localStorage.getItem(`aussenrist.${key}`)) ?? fallback; } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(`aussenrist.${key}`, JSON.stringify(value)); } catch { /* privater Modus */ }
  },
};

let game = null; // { mode, day, questions, results, deadline }
let ticker = null;

function show(id) {
  clearInterval(ticker);
  view.replaceChildren($(`#${id}`).content.cloneNode(true));
  // Oben links steht auf der Startseite der Name, sonst der Zurück-Knopf. Ein Eintrag
  // im Verlauf sorgt dafür, dass auch die Zurück-Geste des Handys zur Startseite führt.
  const home = $("#home");
  const away = id !== "t-start";
  home.textContent = away ? "← Zurück" : "Außenrist";
  home.setAttribute("aria-label", away ? "Zurück zur Startseite" : "Außenrist");
  home.classList.toggle("back", away);
  if (away && !history.state?.away) history.pushState({ away: true }, "");
  $("#board").hidden = ["t-start", "t-final", "t-league"].includes(id);
  scrollTo(0, 0);
}
const on = (act, handler) => $(`[data-act="${act}"]`, view).addEventListener("click", handler);
const fill = (name, text) => { $(`[data-${name}]`, view).textContent = text; };

// Das Tagesspiel überlebt ein Neuladen, auch mitten in einer Frage.
function save() {
  if (game.mode === "daily") store.set("daily", { day: game.day, results: game.results, deadline: game.deadline });
}
function savedDaily(day) {
  const saved = store.get("daily", null);
  return saved?.day === day ? saved : { day, results: [], deadline: null };
}

function updateBoard() {
  $("#b-question").textContent = `${Math.min(game.results.length + 1, ROUND_SIZE)}/${ROUND_SIZE}`;
  $("#b-goals").textContent = goals(game.results);
  $("#b-points").textContent = total(game.results);
}

function start() {
  game = null;
  resetScene();
  show("t-start");
  const day = dayNumber();
  const saved = savedDaily(day);
  const done = saved.results.length === ROUND_SIZE;
  const begun = saved.results.length > 0 || saved.deadline;
  $('[data-act="daily"]', view).textContent = done ? "Heutiges Ergebnis" : begun ? "Weiterspielen" : `Spieltag ${day} starten`;
  on("daily", () => play("daily"));
  on("training", () => play("training"));
  leagueButton();
  sendResult();
  const stats = store.get("stats", NO_STATS);
  if (stats.played) {
    const streak = stats.lastDay >= day - 1 ? stats.streak : 0;
    fill("stats", `Serie: ${streak} ${streak === 1 ? "Tag" : "Tage"} · Bestwert: ${stats.best} Punkte · Gespielt: ${stats.played}`);
  }
}

function play(mode) {
  const day = dayNumber();
  game = mode === "daily"
    ? { mode, questions: dailyQuestions(day), ...savedDaily(day) }
    : { mode, day, questions: trainingQuestions(), results: [], deadline: null };
  advance();
}

const advance = () => (game.results.length === ROUND_SIZE ? final() : ask());

function ask() {
  const current = game;
  const question = game.questions[game.results.length];
  game.deadline ??= Date.now() + SECONDS * 1000;
  save();
  resetScene();
  show("t-question");
  updateBoard();
  fill("q", question.q);
  fill("hint", question.hint);

  const form = $("form", view);
  const input = $("#answer");
  const clock = $(".clock", view);
  const tick = () => {
    const left = Math.max(0, (current.deadline - Date.now()) / 1000);
    $(".fill", view).style.transform = `scaleX(${left / SECONDS})`;
    fill("seconds", `${Math.ceil(left)} s`);
    clock.classList.toggle("low", left <= 5);
    if (left === 0) finish(question, -1, "Die Zeit ist um.");
  };

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const typed = input.value.trim();
    if (!typed) return input.focus();
    const index = findAnswer(question, typed);
    if (index >= 0) return finish(question, index);
    game.deadline -= WRONG_PENALTY * 1000;
    save();
    fill("feedback", `„${typed}“ passt nicht. ${WRONG_PENALTY} Sekunden Abzug.`);
    form.classList.remove("wrong");
    void form.offsetWidth;
    form.classList.add("wrong");
    input.select();
    tick();
  });
  on("skip", () => finish(question, -1, "Übersprungen."));
  input.focus({ preventScroll: true });
  ticker = setInterval(tick, 100);
  tick();
}

/** Schließt die Handytastatur und wartet, bis sie weg ist (höchstens 0,8 s). */
function closeKeyboard() {
  const port = window.visualViewport;
  const covered = () => port && innerHeight - port.height * port.scale > 100;
  const wait = covered();
  document.activeElement?.blur();
  if (!wait) return Promise.resolve();
  return new Promise((resolve) => {
    const check = () => { if (!covered()) end(); };
    const end = () => { clearTimeout(timer); port.removeEventListener("resize", check); resolve(); };
    const timer = setTimeout(end, 800);
    port.addEventListener("resize", check);
  });
}

async function finish(question, index, reason) {
  clearInterval(ticker);
  const current = game;
  const result = index < 0 ? { index, tier: -1, points: 0 } : { index, ...score(question, index) };
  game.results.push(result);
  game.deadline = null;
  save();
  if (game.results.length === ROUND_SIZE && game.mode === "daily") {
    store.set("stats", updateStats(store.get("stats", NO_STATS), game.day, total(game.results)));
  }

  for (const el of view.querySelectorAll("input, button")) el.disabled = true;
  await closeKeyboard(); // sonst läuft der Schuss hinter der Handytastatur ab
  if (game !== current) return;
  canvas.scrollIntoView({ block: "end" });
  await shoot(result.tier);
  if (game !== current) return; // inzwischen zur Startseite gewechselt

  show("t-result");
  updateBoard();
  $("#b-question").textContent = `${game.results.length}/${ROUND_SIZE}`;
  const count = question.a.length;
  if (index < 0) {
    fill("tier", "Drüber");
    fill("points", "+0");
    fill("text", reason);
  } else {
    fill("tier", TIERS[result.tier].name);
    fill("points", `+${result.points}`);
    fill("text", index === 0
      ? `${label(question.a[index])} sagt fast jeder.`
      : index === count - 1
      ? `${label(question.a[index])} ist die seltenste aller ${count} Antworten.`
      : `${label(question.a[index])} ist seltener als ${index} der ${count - 1} anderen Antworten.`);
  }
  if (index < count - 1) fill("rare", `In den Winkel gegangen wäre: ${label(question.a[count - 1])}`);
  const next = $('[data-act="next"]', view);
  next.textContent = game.results.length === ROUND_SIZE ? "Zum Ergebnis" : "Nächste Frage";
  next.addEventListener("click", advance);
  next.focus({ preventScroll: true });
}

function final() {
  resetScene();
  show("t-final");
  const daily = game.mode === "daily";
  const { results, questions, day } = game;
  fill("title", `${total(results)} Punkte`);
  fill("text", `${goals(results)} von ${ROUND_SIZE} Schüssen waren drin. ${daily ? "Morgen gibt es sieben neue Fragen." : "Training zählt nicht für deine Serie."}`);
  $("[data-recap]", view).append(...results.map((r, i) => {
    const li = document.createElement("li");
    const q = document.createElement("span");
    q.className = "rq";
    q.textContent = questions[i].q;
    const answer = document.createElement("strong");
    answer.textContent = r.index < 0 ? "Kein Tor" : label(questions[i].a[r.index]);
    const points = document.createElement("strong");
    points.textContent = r.points;
    li.append(q, answer, points);
    return li;
  }));
  on("training", () => play("training"));
  leagueButton();
  if (daily) sendResult();
  const share = $('[data-act="share"]', view);
  share.hidden = !daily;
  share.addEventListener("click", () => shareOut(
    shareText(day, results, location.origin + location.pathname),
    "Ergebnis kopiert. Du kannst es jetzt einfügen.",
    "Teilen hat nicht geklappt. Mach stattdessen einen Screenshot.",
  ));
  $("h1", view).focus({ preventScroll: true });
}

async function shareOut(text, copied, failed) {
  try {
    if (navigator.share && matchMedia("(pointer: coarse)").matches) return await navigator.share({ text });
    await navigator.clipboard.writeText(text);
    fill("status", copied);
  } catch (error) {
    if (error.name !== "AbortError") fill("status", failed);
  }
}

// ---------- Freundesliga ----------

function leagueButton() {
  $('[data-act="league"]', view).hidden = !leagueEnabled();
  on("league", () => league());
}

/** Meldet das heutige Ergebnis. Klappt es nicht, wird es beim nächsten Öffnen nachgeholt. */
async function sendResult() {
  const secret = store.get("secret", null);
  const day = dayNumber();
  const { results } = savedDaily(day);
  if (!leagueEnabled() || !secret || results.length < ROUND_SIZE || store.get("sent", 0) === day) return;
  try {
    if (await submitResult(secret, day, total(results), goals(results))) store.set("sent", day);
  } catch { /* offline */ }
}

async function league(code = "") {
  game = null;
  resetScene();
  show("t-league");
  const panel = $(".panel", view);
  const open = () => panel.isConnected; // inzwischen woanders?
  const join = $("[data-join]", view);
  const create = $("[data-create]", view);
  const nick = store.get("nick", "");
  join.elements.nick.value = create.elements.nick.value = nick;
  join.elements.code.value = code;
  let by = "today";
  let leagues = [];

  const draw = () => {
    $("[data-switch]", view).hidden = !leagues.length;
    $("[data-leagues]", view).replaceChildren(...leagues.map((l) => leagueTable(l, by, leave)));
  };
  const load = async () => {
    const secret = store.get("secret", null);
    if (!secret) return;
    fill("status", "Tabelle wird geladen …");
    try {
      await sendResult();
      leagues = await loadLeagues(secret, dayNumber());
      if (!open()) return;
      fill("status", "");
      draw();
    } catch (error) {
      if (open()) fill("status", error.message);
    }
  };
  async function leave(l) {
    if (!confirm(`Willst du die Liga „${l.name}“ wirklich verlassen?`)) return;
    try {
      await leaveLeague(store.get("secret", null), l.code);
      if (leagues.length === 1) store.set("sent", 0); // Ergebnis wurde mit gelöscht
      await load();
    } catch (error) {
      if (open()) fill("status", error.message);
    }
  }
  const enter = (form, request) => form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = $("button", form);
    button.disabled = true;
    try {
      const secret = store.get("secret", null) ?? newSecret();
      store.set("secret", secret);
      await request(secret, form.elements);
      store.set("nick", form.elements.nick.value.trim());
      history.replaceState(history.state, "", location.pathname);
      if (!open()) return;
      form.reset();
      join.elements.nick.value = create.elements.nick.value = store.get("nick", "");
      await load();
      if (open()) scrollTo(0, 0);
    } catch (error) {
      if (!open()) return;
      fill("status", error.message);
      $("[data-status]", view).scrollIntoView({ block: "center" });
    } finally {
      button.disabled = false;
    }
  });
  enter(join, (secret, f) => joinLeague(secret, f.nick.value, f.code.value));
  enter(create, (secret, f) => createLeague(secret, f.nick.value, f.name.value));
  for (const button of view.querySelectorAll("[data-by]")) {
    button.addEventListener("click", () => {
      by = button.dataset.by;
      for (const b of view.querySelectorAll("[data-by]")) b.setAttribute("aria-pressed", b === button);
      draw();
    });
  }
  if (code) join.elements.nick.focus();
  else $("h1", view).focus({ preventScroll: true });
  await load();
  if (code && open() && leagues.some((l) => l.code === code)) join.elements.code.value = "";
}

function leagueTable(l, by, leave) {
  const article = $("#t-table").content.cloneNode(true).firstElementChild;
  $("[data-name]", article).textContent = l.name;
  $("tbody", article).append(...ranking(l.rows, by).map((row) => {
    const tr = document.createElement("tr");
    tr.classList.toggle("me", row.me);
    const points = row[by] ?? "noch nicht gespielt";
    for (const text of [row.rank ? `${row.rank}.` : "–", row.nick, points]) {
      const td = document.createElement("td");
      td.textContent = text;
      tr.append(td);
    }
    return tr;
  }));
  const invite = $('[data-act="invite"]', article);
  invite.textContent = `Einladen: ${l.code}`;
  invite.addEventListener("click", () => shareOut(
    `Komm in meine Außenrist-Liga „${l.name}“. Code: ${l.code}\n${location.origin}${location.pathname}?liga=${l.code}`,
    "Einladung kopiert. Schick sie deinen Freunden.",
    `Teilen hat nicht geklappt. Gib deinen Freunden den Code ${l.code}.`,
  ));
  $('[data-act="leave"]', article).addEventListener("click", () => leave(l));
  return article;
}

$("#home").addEventListener("click", () => {
  if (history.state?.away) history.back(); // löst popstate aus
  else start();
});
addEventListener("popstate", () => {
  if (history.state?.away) return history.back(); // "Vorwärts" führt nirgendwohin
  history.replaceState(null, "", location.pathname);
  start();
});
canvas.addEventListener("click", skipShot);
addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.repeat) skipShot();
});
drawScene(canvas);
const invited = leagueEnabled() ? inviteCode(location.search) : "";
if (invited) league(invited);
else start();

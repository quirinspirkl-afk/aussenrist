import { findAnswer, label } from "./match.js";
import { drawScene, resetScene, shoot, skipShot } from "./scene.js";
import {
  ROUND_SIZE, SECONDS, TIERS, WRONG_PENALTY,
  dailyQuestions, dayNumber, goals, score, shareText, total, trainingQuestions, updateStats,
} from "./game.js";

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
  $("#board").hidden = id === "t-start" || id === "t-final";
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
  document.activeElement?.blur(); // schließt die Handytastatur, damit das Tor sichtbar ist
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
  const share = $('[data-act="share"]', view);
  share.hidden = !daily;
  share.addEventListener("click", async () => {
    const text = shareText(day, results, location.origin + location.pathname);
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) {
        await navigator.share({ text });
      } else {
        await navigator.clipboard.writeText(text);
        fill("status", "Ergebnis kopiert. Du kannst es jetzt einfügen.");
      }
    } catch (error) {
      if (error.name !== "AbortError") fill("status", "Teilen hat nicht geklappt. Mach stattdessen einen Screenshot.");
    }
  });
  $("h1", view).focus({ preventScroll: true });
}

$("#home").addEventListener("click", start);
canvas.addEventListener("click", skipShot);
addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.repeat) skipShot();
});
drawScene(canvas);
start();

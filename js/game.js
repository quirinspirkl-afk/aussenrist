import { QUESTIONS } from "./questions.js";
import { WIKI_QUESTIONS } from "./questions-wiki.js";

// Pakete werden nacheinander gespielt. Neue nur hinten anhängen, dann bleiben
// vergangene Spieltage und gespeicherte Ergebnisse unverändert.
export const PACKS = [QUESTIONS, WIKI_QUESTIONS];
const ALL = PACKS.flat();

export const ROUND_SIZE = 7;
export const SECONDS = 25;
export const WRONG_PENALTY = 3;
const FIRST_DAY = Date.UTC(2026, 11, 22);

export const TIERS = [
  { name: "Abstauber", mark: "⬜" },
  { name: "Flachschuss", mark: "🟦" },
  { name: "Volley", mark: "🟨" },
  { name: "Freistoß", mark: "🟧" },
  { name: "Außenrist", mark: "🟥" },
];
export const MISS_MARK = "⬛";

/** Fortlaufende Nummer des Spieltags nach lokalem Datum, beginnend bei 1. */
export function dayNumber(date = new Date()) {
  const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((day - FIRST_DAY) / 86400000) + 1;
}

function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(list, rng) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Für alle dieselben Fragen. Erst wenn alle dran waren, wird neu gemischt. */
export function dailyQuestions(day, packs = PACKS) {
  let left = Math.max(day, 1) - 1;
  for (let i = 0; ; i++) {
    const pack = packs[i] ?? packs.flat();
    const days = Math.floor(pack.length / ROUND_SIZE);
    if (left < days) return shuffle(pack, random(i + 1)).slice(left * ROUND_SIZE, (left + 1) * ROUND_SIZE);
    left -= days;
  }
}

export const trainingQuestions = (pool = ALL) => shuffle(pool, Math.random).slice(0, ROUND_SIZE);

/** Punkte (20 bis 100) und Stufe (0 bis 4) aus dem Platz in der Liste. */
export function score(question, index) {
  const rarity = index / (question.a.length - 1);
  return {
    points: Math.round(20 + 80 * rarity),
    tier: Math.min(4, Math.floor(rarity * 5)),
  };
}

export const total = (results) => results.reduce((sum, r) => sum + r.points, 0);
export const goals = (results) => results.filter((r) => r.index >= 0).length;

export function shareText(day, results, url) {
  const marks = results.map((r) => (r.index < 0 ? MISS_MARK : TIERS[r.tier].mark)).join("");
  return `Außenrist #${day}: ${total(results)} Punkte, ${goals(results)}/${results.length} Tore\n${marks}\n${url}`;
}

/** Statistik nach einem beendeten Tagesspiel. */
export function updateStats(stats, day, points) {
  if (stats.lastDay === day) return stats;
  return {
    lastDay: day,
    played: stats.played + 1,
    streak: stats.lastDay === day - 1 ? stats.streak + 1 : 1,
    best: Math.max(stats.best, points),
  };
}

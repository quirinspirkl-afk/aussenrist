// Spricht mit der Liga-Datenbank (supabase/liga.sql) und ordnet die Tabelle.
import { LEAGUE } from "./config.js";

export const leagueEnabled = () => Boolean(LEAGUE.url && LEAGUE.key);

const MESSAGES = {
  SPITZNAME: "Der Spitzname braucht 1 bis 16 Zeichen.",
  LIGANAME: "Der Liganame braucht 1 bis 24 Zeichen.",
  CODE_UNBEKANNT: "Diesen Code gibt es nicht. Prüfe ihn noch einmal.",
  NAME_VERGEBEN: "Diesen Spitznamen gibt es in der Liga schon. Nimm einen anderen.",
  LIGA_VOLL: "Diese Liga ist mit 50 Leuten voll.",
  ZU_VIELE_LIGEN: "Du bist schon in 10 Ligen. Verlass zuerst eine.",
};
const OFFLINE = "Die Liga ist gerade nicht erreichbar. Versuch es später noch einmal.";

async function call(name, params) {
  let response, data;
  try {
    response = await fetch(`${LEAGUE.url}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: { apikey: LEAGUE.key, "Content-Type": "application/json" },
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(10000),
    });
    const text = await response.text();
    data = text ? JSON.parse(text) : null;
  } catch {
    throw new Error(OFFLINE);
  }
  if (!response.ok) throw new Error(MESSAGES[data?.message] ?? OFFLINE);
  return data;
}

/** Geheimer Schlüssel dieses Geräts; er ersetzt die Anmeldung. */
export function newSecret() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
}

export const createLeague = (secret, nick, name) => call("liga_create", { p_secret: secret, p_nick: nick, p_name: name });
export const joinLeague = (secret, nick, code) => call("liga_join", { p_secret: secret, p_nick: nick, p_code: code });
export const submitResult = (secret, day, points, goals) => call("liga_submit", { p_secret: secret, p_day: day, p_points: points, p_goals: goals });
export const loadLeagues = (secret, day) => call("liga_tables", { p_secret: secret, p_day: day });
export const leaveLeague = (secret, code) => call("liga_leave", { p_secret: secret, p_code: code });

/** Sortiert nach "today" oder "total". Gleiche Punkte ergeben denselben Platz. */
export function ranking(rows, by) {
  const value = (row) => row[by] ?? -1;
  const sorted = [...rows].sort((a, b) => value(b) - value(a) || a.nick.localeCompare(b.nick, "de"));
  return sorted.map((row) => ({ ...row, rank: value(row) < 0 ? null : 1 + sorted.filter((r) => value(r) > value(row)).length }));
}

/** Code aus einem Einladungslink wie ...?liga=ABC234, sonst "". */
export function inviteCode(search) {
  const code = (new URLSearchParams(search).get("liga") ?? "").toUpperCase();
  return /^[A-Z0-9]{6}$/.test(code) ? code : "";
}

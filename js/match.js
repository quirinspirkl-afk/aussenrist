// Findet zur Eingabe die passende Antwort und verzeiht kleine Tippfehler.

export function normalize(text) {
  return text
    .toLowerCase()
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// "mueller" und "müller" sollen gleich sein.
const foldUmlauts = (s) => s.replace(/([aou])e/g, "$1");

// Echte, aber andere Namen, die nur einen Tippfehler entfernt liegen.
const DISTINCT = new Set(["gambia", "irland", "island", "nordkorea"]);

/** Tippfehler-Abstand; vertauschte Nachbarbuchstaben zählen als ein Fehler. */
export function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(
        d[i - 1][j] + 1,
        d[i][j - 1] + 1,
        d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

export const label = (entry) => entry.split("|")[0];

function spellings(entry, people) {
  const names = entry.split("|").map(normalize);
  if (!people) return names;
  // Bei "Virgil van Dijk" zählen auch "van Dijk" und "Dijk".
  return names.flatMap((name) => {
    const words = name.split(" ");
    return words.map((_, i) => words.slice(i).join(" ")).filter((part, i) => i === 0 || part.length > 2);
  });
}

/** Index der passenden Antwort oder -1. */
export function findAnswer(question, input) {
  const typed = normalize(input);
  if (!typed) return -1;
  const all = question.a.map((entry) => spellings(entry, question.people));

  // Voller Name vor Nachname, sonst träfe "Ronaldo" den falschen.
  const full = question.a.findIndex((entry) => entry.split("|").some((name) => normalize(name) === typed));
  if (full >= 0) return full;
  const exact = all.findIndex((names) => names.includes(typed));
  if (exact >= 0) return exact;

  const folded = foldUmlauts(typed);
  const umlaut = all.findIndex((names) => names.some((n) => foldUmlauts(n) === folded));
  if (umlaut >= 0) return umlaut;

  if (DISTINCT.has(typed)) return -1;
  const allowed = typed.length >= 8 ? 2 : typed.length >= 5 ? 1 : 0;
  let best = -1;
  let bestDistance = allowed + 1;
  let tie = false;
  all.forEach((names, i) => {
    // Kurze Kürzel wie "HSV" müssen exakt stimmen.
    const near = Math.min(...names.filter((n) => n.length >= 5).map((n) => distance(typed, n)));
    if (near < bestDistance) {
      best = i;
      bestDistance = near;
      tie = false;
    } else if (near === bestDistance && near <= allowed) {
      tie = true;
    }
  });
  return tie ? -1 : best;
}

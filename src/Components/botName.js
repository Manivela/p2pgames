// Bots' names: the regulars at a coffeehouse table, each its own first
// letter, so a seat's initial (its round face) tells one bot from another.
// A bot takes one whose letter nobody in the room has; two people sharing a
// letter are told apart by their seats' colours.
export const BOT_NAMES = [
  "Abi",
  "Bekçi",
  "Cimri",
  "Çaycı",
  "Dayı",
  "Emmi",
  "Fırıncı",
  "Gazozcu",
  "Hemşo",
  "Kamyoncu",
  "Leblebici",
  "Muhtar",
  "Nine",
  "Paşa",
  "Reis",
  "Şef",
  "Tonton",
  "Usta",
  "Yenge",
  "Zübük",
];

// a name's first letter or digit, as a seat's face shows it: a bot's 🤖
// before its name passed over
export const initial = (name = "") =>
  (name.match(/[\p{L}\p{N}]/u)?.[0] ?? "").toLocaleUpperCase();

// a bot's name, 🤖 before it, at random from those whose letter none of
// `names` (everyone in the room, bots too) starts with; with every letter
// taken, any not taken whole
export function botName(names, random = Math.random) {
  const there = names.filter(Boolean);
  const taken = new Set(there.map(initial));
  const free = BOT_NAMES.filter((n) => !taken.has(initial(n)));
  const pool = free.length
    ? free
    : BOT_NAMES.filter((n) => !there.includes(`🤖 ${n}`));
  return `🤖 ${pool[Math.floor(random() * pool.length)] ?? BOT_NAMES[0]}`;
}

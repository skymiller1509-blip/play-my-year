// Play My Year — sample years for the Wall seed.
// Six fictional years, generated from small personas so the Wall of Years
// never looks empty. Each one passes the same zod schema as AI output.
// The seed-wall function inserts these (by slug, ON CONFLICT DO NOTHING).

import { yearSchema, type GeneratedYear, type Terrain } from "./year.ts";

interface Persona {
  slug: string;
  owner: string;
  title: string;
  palette: [string, string, string];
  wins: string[]; // 3 wins -> power-ups
  struggles: string[]; // 3 struggles -> enemies
  boss: string;
  bossTaunt: string;
  bossDefeat: string;
  learned: string;
  keptGoing: string;
  word: string;
  bestMonthIdx: number; // 0-based, easiest level
  worstMonthIdx: number; // 0-based, hardest level
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const TERRAINS: Terrain[] = ["city", "forest", "ice", "desert", "space", "ocean", "office", "night"];
const STORIES = [
  "A fresh save file. Anything can happen.",
  "The grind begins. Snacks are essential.",
  "Plot twist! Nobody saw this coming.",
  "Side quest unlocked: actually resting.",
  "The montage scene. Music swells.",
  "Boss energy detected nearby...",
  "A quiet level. The calm before the storm.",
  "New gear acquired: confidence.",
  "The group chat believes in you.",
  "Checkpoint reached. Save often.",
  "The hardest level yet. Breathe.",
  "Final stretch. Everything you learned, at once.",
];

function buildYear(p: Persona): GeneratedYear {
  const levels = MONTHS.map((month, i) => {
    const difficulty = i === p.bestMonthIdx ? 1 : i === p.worstMonthIdx ? 5 : 2 + ((i * 7 + p.slug.length) % 3);
    const terrain = TERRAINS[(i + p.slug.length) % TERRAINS.length];
    const s1 = p.struggles[i % p.struggles.length];
    const s2 = p.struggles[(i + 1) % p.struggles.length];
    const enemies =
      difficulty >= 4
        ? [
            { name: s1, type: "walker" as const },
            { name: s2, type: i % 2 === 0 ? ("flyer" as const) : ("jumper" as const) },
          ]
        : [{ name: s1, type: (["walker", "flyer", "jumper"] as const)[i % 3] }];
    return {
      month,
      name: `${month} Quest`,
      story: STORIES[i].slice(0, 80),
      difficulty,
      terrain,
      enemies,
      powerup: {
        name: p.wins[i % p.wins.length],
        effect: (["speed", "jump", "shield", "double"] as const)[i % 4],
      },
      collectible: p.learned,
    };
  });
  const year: GeneratedYear = {
    title: p.title,
    theme: { palette: p.palette },
    levels,
    boss: {
      name: p.boss.toUpperCase(),
      taunt: p.bossTaunt,
      attackPattern: (["charge", "rain", "split"] as const)[p.slug.length % 3],
      hp: 3 + (p.slug.length % 4),
      defeatLine: p.bossDefeat,
    },
    ending: {
      headline: `YOU DID IT, ${p.owner.toUpperCase()}!`,
      message: `Twelve months, twelve levels. ${p.keptGoing} kept you going, and ${p.learned.toLowerCase()} is yours forever.`,
      word: p.word,
    },
  };
  return yearSchema.parse(year);
}

const PERSONAS: Persona[] = [
  {
    slug: "maya-2026", owner: "Maya", title: "Maya's 2026: The First Draft",
    palette: ["#ff3ea5", "#ffd319", "#7cff4f"],
    wins: ["First Novel Draft", "Morning Runs", "New Apartment"],
    struggles: ["Writer's Block", "The Rejection Letter", "Empty Bank Account"],
    boss: "The Blank Page", bossTaunt: "You have no story to tell.",
    bossDefeat: "Chapter one, done. The story lives!",
    learned: "Persistence", keptGoing: "Coffee and stubbornness", word: "drafted",
    bestMonthIdx: 3, worstMonthIdx: 10,
  },
  {
    slug: "leo-2026", owner: "Leo", title: "Leo's 2026: Rookie Season",
    palette: ["#2de2e6", "#ff3ea5", "#ffd319"],
    wins: ["First Marathon", "Promotion", "Learned Guitar"],
    struggles: ["The Injury", "Monday Meetings", "Self Doubt"],
    boss: "The Wall at Mile 20", bossTaunt: "Your legs are done. Walk home.",
    bossDefeat: "Over the wall. Finish line in sight!",
    learned: "Endurance", keptGoing: "My running club", word: "finisher",
    bestMonthIdx: 4, worstMonthIdx: 1,
  },
  {
    slug: "zara-2026", owner: "Zara", title: "Zara's 2026: The Side Hustle",
    palette: ["#7cff4f", "#2de2e6", "#ff3ea5"],
    wins: ["First Sale", "1000 Followers", "Quit the Day Job"],
    struggles: ["The Algorithm", "Burnout", "The Tax Form"],
    boss: "The Algorithm", bossTaunt: "Nobody will ever see your work.",
    bossDefeat: "Viral! The shop sells out!",
    learned: "Marketing", keptGoing: "My first customer", word: "launched",
    bestMonthIdx: 8, worstMonthIdx: 6,
  },
  {
    slug: "sam-2026", owner: "Sam", title: "Sam's 2026: Back to School",
    palette: ["#ffd319", "#ff3ea5", "#2de2e6"],
    wins: ["Passed Finals", "New Best Friend", "Coding Bootcamp"],
    struggles: ["The Exam", "Homesickness", "The Group Project"],
    boss: "The Final Exam", bossTaunt: "You studied nothing. Panic!",
    bossDefeat: "Passed! The cap flies high!",
    learned: "Python", keptGoing: "Late-night study snacks", word: "graduated",
    bestMonthIdx: 5, worstMonthIdx: 2,
  },
  {
    slug: "nina-2026", owner: "Nina", title: "Nina's 2026: The Garden Year",
    palette: ["#7cff4f", "#ffd319", "#2de2e6"],
    wins: ["First Harvest", "Community Garden", "Sourdough Starter"],
    struggles: ["The Aphids", "The Drought", "The Slugs"],
    boss: "The Great Drought", bossTaunt: "Nothing will grow here again.",
    bossDefeat: "Rain at last! The garden blooms!",
    learned: "Patience", keptGoing: "The smell of rain", word: "grown",
    bestMonthIdx: 6, worstMonthIdx: 0,
  },
  {
    slug: "omar-2026", owner: "Omar", title: "Omar's 2026: The World Tour",
    palette: ["#2de2e6", "#7cff4f", "#ff3ea5"],
    wins: ["Three Countries", "Street Food Tour", "New Language"],
    struggles: ["Lost Luggage", "Jet Lag", "The Language Barrier"],
    boss: "The Missed Flight", bossTaunt: "You are stranded. Go home.",
    bossDefeat: "Rebooked! The adventure continues!",
    learned: "Spanish", keptGoing: "Postcards from home", word: "wanderer",
    bestMonthIdx: 7, worstMonthIdx: 9,
  },
];

/** The six seed games: { slug, owner_name, title, year } */
export const SAMPLE_YEARS = PERSONAS.map((p) => ({
  slug: p.slug,
  owner_name: p.owner,
  title: p.title,
  year: buildYear(p),
}));

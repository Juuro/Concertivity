export interface GuideStep {
  heading: string
  paragraphs: readonly string[]
}

export interface Guide {
  /** Address under /guides/. Unique; lowercase with hyphens. */
  slug: string
  /** Page heading and title. Unique. */
  title: string
  /** Search and preview text. Unique; about 160 characters at most. */
  description: string
  /** Direct answer shown first. Useful without Concertivity. */
  answer: string
  /** Advice that works without Concertivity. At least one. */
  steps: readonly GuideStep[]
  /** How Concertivity helps. Only features live in production. */
  product: readonly string[]
}

export const GUIDES: readonly Guide[] = [
  {
    slug: "track-concerts",
    title: "How to track concerts you have attended",
    description:
      "Keep one list of every show: date, artist, venue and city. What to note down, where to keep it and how to fill in older concerts.",
    answer:
      "Keep a single list with one entry per show: the date, the artists, the venue and the city. Add each concert soon after you go, then work backwards through older ones when you have time.",
    steps: [
      {
        heading: "Decide what to note for each show",
        paragraphs: [
          "Date, headliner, venue and city are enough to tell any two shows apart. Support acts, the ticket price and whether it was a festival are worth adding while you still remember them.",
        ],
      },
      {
        heading: "Pick one place to keep the list",
        paragraphs: [
          "A notebook or a spreadsheet works. What matters is that there is only one list, so you never wonder which copy is complete. With a spreadsheet, give each detail its own column so you can sort and count later.",
        ],
      },
      {
        heading: "Fill in the past a little at a time",
        paragraphs: [
          "Start with the shows you are sure about. Ticket emails, photos and calendar entries usually turn up more than you expect.",
        ],
      },
    ],
    product: [
      "Concertivity is a web app made for this list. You log each concert with its date, venue, city and lineup, mark festivals, and add the ticket price if you like. Logging is free and unlimited.",
      "Your shows are turned into statistics and placed on a map, and you can download your data as JSON or CSV at any time.",
    ],
  },
  {
    slug: "rebuild-concert-history",
    title: "How to rebuild your concert history",
    description:
      "Recover the shows you have been to from memory, tickets, photos and old emails, and turn scattered clues into dates and venues.",
    answer:
      "Collect every trace first: ticket stubs, booking emails, photos and calendar entries. Then match each clue to a date and venue, and ask the people who came with you about the gaps.",
    steps: [
      {
        heading: "Search your inbox and your photos",
        paragraphs: [
          "Search your email for ticket sellers and words like ticket or order. Photos taken on your phone usually carry the date, and often the place.",
        ],
      },
      {
        heading: "Anchor the shows you only half remember",
        paragraphs: [
          "Think of where you lived, who you went with and which album the band was touring. That often narrows a show down to a year, and public setlist archives can give you the exact night.",
        ],
      },
      {
        heading: "Write down what you are unsure about",
        paragraphs: [
          "An entry with a guessed date is still useful. Note that it is a guess and correct it when you find the ticket.",
        ],
      },
    ],
    product: [
      "When you add a concert in Concertivity, you can use Help me remember to recover the details of a show. Describe what you still know in your own words, and it helps you work out the artist, venue, date and city. You can add a match with one click and edit it later.",
      "Your description is sent to an external AI provider to work out what you mean, as explained in the privacy policy. It will not find every show, and you can always add one by hand.",
    ],
  },
  {
    slug: "concert-statistics",
    title: "How to see your concert statistics",
    description:
      "Count the concerts, bands, cities and years in your live music history, and see where your shows happened on a map.",
    answer:
      "Put every show in one list with the artists, city and date in separate fields. Counting and grouping those fields tells you how many concerts, bands, cities and years you have collected.",
    steps: [
      {
        heading: "Record the same details every time",
        paragraphs: [
          "Statistics are only as good as the list behind them. Spell each band and city the same way, or they will be counted twice.",
        ],
      },
      {
        heading: "Count in a spreadsheet",
        paragraphs: [
          "Add a column for the year, then use a pivot table to count shows per year, city or headliner. The same table shows which bands you keep going back to.",
        ],
      },
    ],
    product: [
      "Concertivity counts for you. Your start page shows how many concerts, bands, cities and years you have logged, and what you have spent if you add ticket prices.",
      "Once you have logged past concerts, charts show the years, bands and cities with the most shows.",
      "A map shows where your shows took place.",
    ],
  },
  {
    slug: "share-concert-history",
    title: "How to share your concert history",
    description:
      "Share the shows you have been to without giving away more than you want: what to leave out, and how public profiles work.",
    answer:
      "Share a list or a link that shows the artists and dates, and leave out anything private such as ticket prices or places near your home. Decide who should see it before you send it.",
    steps: [
      {
        heading: "Decide what stays private",
        paragraphs: [
          "Artists and years make good conversation. Venues and exact dates reveal where you were, and ticket prices reveal what you spend.",
        ],
      },
      {
        heading: "Choose how to share",
        paragraphs: [
          "For a few friends, a screenshot or an exported list is enough. For anyone you want to keep up to date, a link to a page is easier than sending new copies.",
        ],
      },
    ],
    product: [
      "Concertivity profiles are private by default. If you choose a username and make your profile public in Settings, anyone with the link can see your concert history. Location and cost details are hidden unless you turn that off.",
      "Public profiles ask search engines not to list them, and you can make yours private again at any time.",
    ],
  },
]

export function getGuide(slug: string): Guide | undefined {
  return GUIDES.find((guide) => guide.slug === slug)
}

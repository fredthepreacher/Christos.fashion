// ============================================================
// The meaning behind each Christos design — one source of truth for
// product pages, collection pages and the guides. Scripture is quoted
// from the King James Version (public domain) so it can be reproduced
// freely. Keyed by the design's slug prefix, matched against the live
// product slug, so a new Printify product picks up its meaning
// automatically when its title starts with a known design name. Two designs
// share a guide with a sister design, so their link opens at their own section.
// ============================================================
const MEANINGS = [
  {
    key: 'faith-over-fear', name: 'Faith Over Fear', art: '/assets/designs/faith-over-fear-clean.webp',
    verse: 'For God hath not given us the spirit of fear; but of power, and of love, and of a sound mind.', ref: '2 Timothy 1:7',
    summary: '“Faith Over Fear” is shorthand for 2 Timothy 1:7: fear may show up first, but it is not the spirit God gives. The shirt is a daily decision to let trust in God — not anxiety — have the final word.',
    guide: '/guides/faith-over-fear-meaning.html',
  },
  {
    key: 'jesus-saves', name: 'Jesus Saves', art: '/assets/designs/jesus-saves-hat-clean.webp',
    verse: 'For whosoever shall call upon the name of the Lord shall be saved.', ref: 'Romans 10:13',
    summary: '“Jesus Saves” is the Gospel in two words: salvation comes through Jesus Christ — His death and resurrection — and it is offered to anyone who calls on Him.',
    guide: '/guides/jesus-saves-meaning.html',
  },
  {
    key: 'scripture-is-my-therapy', name: 'Scripture Is My Therapy', art: '/assets/designs/scripture-is-my-therapy.webp',
    verse: 'Thy word is a lamp unto my feet, and a light unto my path.', ref: 'Psalm 119:105',
    summary: '“Scripture Is My Therapy” says where a believer turns first for truth, perspective and comfort: God’s Word. It is a statement of faith, not a rejection of professional care.',
    guide: '/guides/scripture-is-my-therapy-meaning.html',
  },
  {
    key: 'prayer-is-my-therapy', name: 'Prayer Is My Therapy', art: '/assets/designs/prayer-is-my-therapy.webp',
    verse: 'Be careful for nothing; but in every thing by prayer and supplication with thanksgiving let your requests be made known unto God.', ref: 'Philippians 4:6',
    summary: '“Prayer Is My Therapy” is a reminder to bring every burden, question and victory to God in prayer (Philippians 4:6–7). It expresses faith; it does not replace appropriate care.',
    guide: '/guides/scripture-is-my-therapy-meaning.html#prayer',
  },
  {
    key: 'pray-work-repeat', name: 'Pray. Work. Repeat.', art: '/assets/designs/pray-work-repeat-clean.webp',
    verse: 'And whatsoever ye do, do it heartily, as to the Lord, and not unto men.', ref: 'Colossians 3:23',
    summary: '“Pray. Work. Repeat.” is a daily rhythm: start with God, work with excellence as unto the Lord (Colossians 3:23), and do it again tomorrow.',
    guide: '/guides/pray-work-repeat-meaning.html',
  },
  {
    key: 'work-hard-god-first', name: 'Work Hard, God First', art: '/assets/designs/work-hard-god-first.webp',
    verse: 'But seek ye first the kingdom of God, and his righteousness; and all these things shall be added unto you.', ref: 'Matthew 6:33',
    summary: '“Work Hard, God First” puts ambition in the right order: seek God first (Matthew 6:33), then give your work everything you have.',
    guide: '/guides/pray-work-repeat-meaning.html#god-first',
  },
  {
    key: 'built-by-faith', name: 'Built by Faith', art: '/assets/designs/built-by-faith-clean.webp',
    verse: 'For we walk by faith, not by sight.', ref: '2 Corinthians 5:7',
    summary: '“Built by Faith” is a testimony: whatever you have become was built one step of trust at a time — walking by faith, not by sight (2 Corinthians 5:7).',
    guide: '/guides/built-by-faith-meaning.html',
  },
  {
    key: 'i-thought-it-was-over', name: 'I Thought It Was Over', art: '/assets/designs/i-thought-it-was-over-clean.webp',
    verse: 'And we know that all things work together for good to them that love God, to them who are the called according to his purpose.', ref: 'Romans 8:28',
    summary: '“I Thought It Was Over — God Had Other Plans” is a comeback testimony: the chapter that looked finished was not the end of the story (Romans 8:28).',
    guide: '/guides/i-thought-it-was-over-meaning.html',
  },
];

function meaningFor(slugOrTitle) {
  const s = String(slugOrTitle || '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return MEANINGS.find(m => s.startsWith(m.key) || s.includes(m.key)) || null;
}

module.exports = { MEANINGS, meaningFor };

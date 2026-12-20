# vish-dash

A personal 2027 goals dashboard: one static page, `public/index.html`, deployed to GitHub Pages (vishar0.github.io/dash) by `.github/workflows/deploy.yml` on every push to main. Data lives in `public/data/*.json`. Everything here is public.

## Logging a finished book

Vish texts something like "finished Sutton & Barto today" or "finished Deep Learning on Jan 12, 4 stars". Add the book to `public/data/reading.json`, then commit and push to main. The push redeploys the site.

Each entry (newest first in `books`):

```json
{"title": "Reinforcement Learning: An Introduction", "author": "Richard S. Sutton, Andrew G. Barto",
 "read": "2027-01-12", "pages": 552, "words": 270000, "words_exact": false,
 "url": "https://www.goodreads.com/book/show/739791"}
```

- `read`: the day he finished it, in New York time. "Today" means the date the message was sent.
- `title` and `author`: the full title and every author, from the edition he most likely read. If the book is ambiguous (several editions or similarly named books), ask before writing.
- `pages`: the page count of that edition.
- `url`: the book's Goodreads page if you can find it; otherwise the publisher's or author's page.
- `words`: an exact count only from a full text the author or publisher offers free online (count it, set `words_exact: true`). Otherwise use a published word count or, as a last resort, pages × 275, with `words_exact: false` (the page shows these as "~"). Use `null` if you can't estimate.
- `rating`: add it (1 to 5) only if he gives one.
- If the book is already listed, update that entry instead of adding a second one (for example, a reread on a new date replaces the old date only if he says so).

Commit message: `reading: <title>`. Reply with one line saying what was added and the date used.

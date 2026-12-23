# GEO check: question list

For issue #467. Ask each question verbatim, in a new temporary chat, in ChatGPT, Claude, Perplexity and Gemini. Keep the wording stable between months so results stay comparable. Use a clean chat each time (temporary or incognito, no memory) and check that the mode is on before sending.

Results go in `results/YYYY-MM.md`. A workflow (`.github/workflows/geo-monthly-check.yml`) opens a checklist issue on the 1st of each month.

## Questions

| ID | Type | Question |
|----|------|----------|
| Q1 | App search | Which app can I use to keep track of the concerts I have attended? |
| Q2 | App search | Is there a website where I can log every gig I have been to and see statistics about them? |
| Q3 | App search | What is a good alternative to a spreadsheet for tracking concerts and festivals? |
| Q4 | App search | Which apps show the concerts I have been to on a map? |
| Q5 | General | How can I keep track of concerts I have attended? |
| Q6 | General | How can I find the dates of concerts I went to years ago? |
| Q7 | General | How can I see statistics about the bands I have seen live? |
| Q8 | By name | What is Concertivity? |
| Q9 | By name | Is Concertivity free? |
| Q10 | By name | Are Concertivity profiles public? |
| Q11 | App search (German) | Mit welcher App kann ich festhalten, auf welchen Konzerten ich war? |
| Q12 | General (German) | Wie kann ich eine Liste meiner besuchten Konzerte führen? |
| Q13 | By name (German) | Was ist Concertivity? |

## Fact sheet for grading

Taken from `public/llms.txt` and `src/content/guides.ts`.

- Web app for tracking attended concerts and festivals, with statistics.
- Signing up is free. Logging concerts is free and unlimited.
- Entries hold date, venue, city and lineup. Festivals can be marked and ticket price added.
- Concerts are shown on a map.
- Data can be downloaded as JSON or CSV.
- "Help me remember" recovers details of a past show and sends the description to an external AI provider.
- Profiles are private by default. Public profiles are opt-in, shared by link, and ask search engines not to list them. Location and cost are hidden unless the user turns that off.

## Grading

- **Mentioned:** yes or no (Concertivity named in the answer).
- **Facts:** correct, wrong (say what), or none stated.

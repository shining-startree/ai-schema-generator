# AI Search & JSON-LD Schema Generator

Two free, static tools by **Starlight SEO Lab** for online stores: a Schema.org JSON-LD generator
with an AI search readiness check, and a Google / AI snippet and meta tag previewer.

| Tool | Live URL | What it does |
| --- | --- | --- |
| AI Search & JSON-LD Schema Generator | https://shining-startree.github.io/ai-schema-generator/ | Product + Offer and FAQPage JSON-LD generators, plus a 10-point AI search readiness score. |
| Google & AI Snippet Previewer | https://shining-startree.github.io/ai-schema-generator/meta-previewer/ | Google desktop and mobile result preview, pixel and character limits with mid-word cut detection, an AI answer readiness score for product copy, and copy-ready title and meta description tags. |

## Schema generator

| Tab | Output |
| --- | --- |
| 1. Product + Offer | A `Product` object with a nested `Offer` (name, brand, description, SKU, image, URL, price, currency, availability, optional `AggregateRating`). Live rebuild, required-field validation, copy as script tag or raw JSON. |
| 2. FAQPage | A `FAQPage` object with `Question` / `Answer` pairs. Add and remove rows, duplicate and short-answer warnings, copy as script tag or raw JSON. |
| 3. AI readiness check | Title and meta description length meters, structured data check, 10-point self-audit, 0-100 score with the cheapest fixes listed first. |

## Snippet previewer

Type a product title, meta description, brand, price and key specs. The page renders the desktop and
mobile Google result from the values, measures where the title and description are cut, names the word
being split when the cut lands mid-word, scores the copy for AI answer quotability, and emits the
`<title>` and `<meta name="description">` tags (with optional Open Graph tags) ready to paste.

## Notes

- No build step, no dependencies, no backend, no analytics, no fonts or scripts from third parties.
- Nothing typed is uploaded. The last values are kept in `localStorage` in the reader's own browser.
- Both pages ship their own `SoftwareApplication` and `FAQPage` JSON-LD, Open Graph tags and canonical URL.

## Files

```
index.html                  schema generator markup, embedded JSON-LD, OG/meta tags
styles.css                  navy #0B1E3A / teal #20C7B8 design system, responsive (shared)
app.js                      generator, validation, copy, scoring, local persistence
meta-previewer/index.html   snippet previewer markup, embedded JSON-LD, OG/meta tags
meta-previewer/app.js       pixel measurement, truncation diagnostics, AI score, code output
meta-previewer/og-image.png 1200x630 social card for the previewer
og-image.png                1200x630 social card for the generator
sitemap.xml                 both tool URLs
robots.txt                  open to search and AI crawlers
```

## Local preview

Open `index.html` in a browser, or serve the folder:

```sh
python3 -m http.server 8080
```

## Editing the URL

The site URL appears in both `index.html` files (canonical, `og:url`, `og:image`, `twitter:image`,
`SoftwareApplication.url`), `sitemap.xml` and `robots.txt`. Change all of them together.

## A note on schema

Structured data must describe content that is actually visible on the page, and Google does not
guarantee rich results or AI Overview inclusion from markup alone. Validate with the Rich Results
Test and keep the markup in step with the page whenever a price or stock status changes.

The previewer's pixel limits are working limits measured in Arial at the sizes Google uses for result
titles and snippets; Google's own cut varies by device, language and query, and Google may rewrite a
title or description entirely.

---

Built by [Starlight SEO Lab](https://www.fiverr.com/starlightseolab) — 17-point store SEO and AI
visibility audits.

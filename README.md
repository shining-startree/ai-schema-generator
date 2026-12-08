# AI Search & JSON-LD Schema Generator

A free, static, single-page tool by **Starlight SEO Lab** that turns product and FAQ details into
Schema.org JSON-LD, and scores a page for AI search readiness.

Live: **https://shining-startree.github.io/ai-schema-generator/**

## What it does

| Tab | Output |
| --- | --- |
| 1. Product + Offer | A `Product` object with a nested `Offer` (name, brand, description, SKU, image, URL, price, currency, availability, optional `AggregateRating`). Live rebuild, required-field validation, copy as script tag or raw JSON. |
| 2. FAQPage | A `FAQPage` object with `Question` / `Answer` pairs. Add and remove rows, duplicate and short-answer warnings, copy as script tag or raw JSON. |
| 3. AI readiness check | Title and meta description length meters, structured data check, 10-point self-audit, 0-100 score with the cheapest fixes listed first. |

## Notes

- No build step, no dependencies, no backend, no analytics, no fonts or scripts from third parties.
- Nothing typed is uploaded. The last values are kept in `localStorage` in the reader's own browser.
- `index.html` ships its own `SoftwareApplication` and `FAQPage` JSON-LD, Open Graph tags, `sitemap.xml` and `robots.txt`, and a generated `og-image.png`.

## Files

```
index.html      markup, embedded JSON-LD, OG/meta tags
styles.css      navy #0B1E3A / teal #20C7B8 design system, responsive
app.js          generators, validation, copy, scoring, local persistence
og-image.png    1200x630 social card
sitemap.xml     single-URL sitemap
robots.txt      open to search and AI crawlers
```

## Local preview

Open `index.html` in a browser, or serve the folder:

```sh
python3 -m http.server 8080
```

## Editing the URL

The site URL appears in `index.html` (canonical, `og:url`, `og:image`, `twitter:image`,
`SoftwareApplication.url`), `sitemap.xml` and `robots.txt`. Change all of them together.

## A note on schema

Structured data must describe content that is actually visible on the page, and Google does not
guarantee rich results or AI Overview inclusion from markup alone. Validate with the Rich Results
Test and keep the markup in step with the page whenever a price or stock status changes.

---

Built by [Starlight SEO Lab](https://www.fiverr.com/starlightseolab) — 17-point store SEO and AI
visibility audits.

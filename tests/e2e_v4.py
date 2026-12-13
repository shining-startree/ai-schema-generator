#!/usr/bin/env python3
"""Schema generator — the 15-type form and the pasted-HTML audit.

  * every type in schema-types.js renders a form and a JSON-LD block
  * nested fields (author.name, offers.price) come out nested, with @type
  * an empty required field is called out before the block is copied
  * the audit measures a real HTML string: title, canonical, alt text,
    JSON-LD, noindex — and says when FAQ rich results do not exist any more

    LD_LIBRARY_PATH=/workspace/tmp/libs/usr/lib/x86_64-linux-gnu python3 tests/e2e_v4.py
"""
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
OUT = HERE / "out"
OUT.mkdir(parents=True, exist_ok=True)
URL = "file://" + str(ROOT / "index.html")
EXE = "/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome"

checks = []


def check(name, ok, detail=""):
    checks.append({"name": name, "pass": bool(ok), "detail": str(detail)})
    print(("PASS " if ok else "FAIL ") + name + ("" if ok else "  → " + str(detail)))


GOOD_HTML = """<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Merino Wool Beanie — warm, 48 g, one size | North Trail Goods</title>
<meta name="description" content="A 100% merino beanie that stays warm at -10C, packs into a coat pocket and fits 54-60 cm heads. Free shipping over $50.">
<link rel="canonical" href="https://example.com/beanie">
<meta property="og:title" content="Merino Wool Beanie">
<meta property="og:image" content="https://example.com/beanie.jpg">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Merino Wool Beanie","image":"https://example.com/beanie.jpg","offers":{"@type":"Offer","price":"29.00","priceCurrency":"USD"},"brand":{"@type":"Brand","name":"North Trail Goods"}}</script>
</head><body>
<h1>Merino Wool Beanie</h1>
<h2>Warmth without weight</h2>
<p>""" + ("The beanie is knitted from 100% merino wool, weighs 48 grams and fits heads from 54 to 60 centimetres. " * 30) + """</p>
<img src="beanie.jpg" alt="Merino wool beanie in charcoal">
<a href="/socks/">Socks</a> <a href="/gloves/">Gloves</a> <a href="/contact">Contact</a>
</body></html>"""

BAD_HTML = """<!doctype html><html><head>
<meta name="robots" content="noindex,nofollow">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"FAQPage",}</script>
</head><body><h1>One</h1><h1>Two</h1><img src="a.jpg"><img src="b.jpg"></body></html>"""


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=EXE, args=["--no-sandbox"])
        page = browser.new_page(viewport={"width": 1440, "height": 1000})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)

        page.goto(URL, wait_until="load")
        page.wait_for_selector(".tab", timeout=15000)

        # ---------- the type list ----------
        page.click("#tab-anytype")
        page.wait_for_function("document.documentElement.dataset.anytypeReady === '1'", timeout=15000)
        types = page.evaluate("() => window.ANYTYPE.types()")
        check("fifteen types are offered", len(types) == 15, types)
        for needed in ["Article", "Breadcrumb", "Event", "FAQ", "HowTo", "JobPosting", "LocalBusiness",
                       "Organization", "Person", "Product", "Recipe", "VideoObject", "WebSite"]:
            if needed not in types:
                check("type present: " + needed, False, types)
        check("the Merkle set is covered", all(t in types for t in
              ["Article", "Breadcrumb", "Event", "FAQ", "HowTo", "JobPosting", "LocalBusiness",
               "Organization", "Person", "Product", "Recipe", "VideoObject", "WebSite"]), types)

        # ---------- Article: nested author + required check ----------
        page.select_option("#at-type", "Article")
        page.wait_for_timeout(200)
        page.fill("#at-headline", "How a $4 supplier price becomes a $24 retail price")
        page.fill("#at-author-name", "Chanbyeol Son")
        page.fill("#at-datePublished", "2026-12-14")
        page.fill("#at-publisher-name", "Starlight Web Lab")
        page.wait_for_timeout(250)
        data = json.loads(page.evaluate("() => window.ANYTYPE.json()"))
        check("Article type is set", data.get("@type") == "Article", data.get("@type"))
        check("author is a nested Person", data.get("author", {}).get("@type") == "Person" and data["author"].get("name") == "Chanbyeol Son", data.get("author"))
        check("publisher is a nested Organization", data.get("publisher", {}).get("@type") == "Organization", data.get("publisher"))
        status = page.inner_text("#at-status")
        check("the missing image is flagged, not silently dropped", "image" in status.lower(), status)

        # ---------- Breadcrumb: position list ----------
        page.select_option("#at-type", "Breadcrumb")
        page.wait_for_timeout(150)
        page.fill("#at-items", "Home | https://example.com/\nShoes | https://example.com/shoes/\nBeanie | https://example.com/shoes/beanie")
        page.wait_for_timeout(250)
        crumb = json.loads(page.evaluate("() => window.ANYTYPE.json()"))
        items = crumb.get("itemListElement", [])
        check("breadcrumb items become ListItems", len(items) == 3 and items[0]["@type"] == "ListItem", items[:2])
        check("breadcrumb positions count from 1", [i["position"] for i in items] == [1, 2, 3], [i.get("position") for i in items])

        # ---------- HowTo steps + Recipe ----------
        page.select_option("#at-type", "HowTo")
        page.wait_for_timeout(150)
        page.fill("#at-name", "Find the HTS line for a product")
        page.fill("#at-steps", "Read the chapter notes\nSearch by keyword\nConfirm with a broker")
        page.wait_for_timeout(250)
        howto = json.loads(page.evaluate("() => window.ANYTYPE.json()"))
        steps = howto.get("step", [])
        check("HowTo steps become HowToStep", len(steps) == 3 and steps[0]["@type"] == "HowToStep", steps[:1])

        page.select_option("#at-type", "Recipe")
        page.wait_for_timeout(150)
        page.fill("#at-recipeIngredient", "2 cups rice\n1 cup kimchi")
        page.fill("#at-recipeInstructions", "Fry the kimchi\nAdd the rice")
        page.wait_for_timeout(250)
        recipe = json.loads(page.evaluate("() => window.ANYTYPE.json()"))
        check("Recipe ingredients stay a list", recipe.get("recipeIngredient") == ["2 cups rice", "1 cup kimchi"], recipe.get("recipeIngredient"))

        # ---------- Product offer price stays a string, with currency ----------
        page.select_option("#at-type", "Product")
        page.wait_for_timeout(150)
        page.fill("#at-name", "Merino Wool Beanie")
        page.fill("#at-description", "100% merino beanie, 48 g.")
        page.fill("#at-offers-price", "29")
        page.fill("#at-offers-priceCurrency", "USD")
        page.wait_for_timeout(250)
        product = json.loads(page.evaluate("() => window.ANYTYPE.json()"))
        check("offer price is a string with a currency", product["offers"]["price"] == "29" and product["offers"]["priceCurrency"] == "USD", product.get("offers"))
        check("offer type is added", product["offers"].get("@type") == "Offer", product["offers"].get("@type"))
        page.screenshot(path=str(OUT / "v4-anytype.png"), full_page=False)

        # ---------- the HTML audit: a good page ----------
        page.click("#tab-audit")
        page.wait_for_function("document.documentElement.dataset.auditReady === '1'", timeout=15000)
        page.fill("#aud-html", GOOD_HTML)
        page.eval_on_selector("#aud-run", "e => e.click()")
        page.wait_for_function("() => window.AUDIT.last() !== null", timeout=10000)
        good = page.evaluate("() => window.AUDIT.last()")
        check("a good page scores well", good["score"] >= 80, good["score"])
        check("the Product type is recognised", "Product" in good["types"], good["types"])
        check("the measured title is quoted", "Merino Wool Beanie" in good["title"], good["title"][:60])
        good_states = {c["id"]: c["state"] for c in good["checks"]}
        check("canonical passes", good_states.get("canonical") == "pass", good_states)
        check("alt text passes", good_states.get("alt") == "pass", good_states)

        # ---------- the HTML audit: a bad page ----------
        page.fill("#aud-html", BAD_HTML)
        page.eval_on_selector("#aud-run", "e => e.click()")
        page.wait_for_function("() => window.AUDIT.last().score < 60", timeout=10000)
        bad = page.evaluate("() => window.AUDIT.last()")
        check("a noindex page with broken JSON-LD scores low", bad["score"] < 40, bad["score"])
        bad_states = {c["id"]: c["state"] for c in bad["checks"]}
        check("noindex is a hard fail", bad_states.get("robots") == "fail", bad_states)
        check("a JSON-LD syntax error is a hard fail", bad_states.get("jsonld-parse") == "fail", bad_states)
        check("two H1s is a warning", bad_states.get("h1") == "warn", bad_states)
        check("missing canonical fails", bad_states.get("canonical") == "fail", bad_states)

        # ---------- FAQ wording ----------
        page.fill("#aud-html", "<html lang='en'><head><title>Beanie — North Trail Goods, warm merino</title>"
                  "<meta name='description' content='A merino beanie that stays warm, packs small and fits most heads. Free shipping over fifty dollars.'>"
                  "<link rel='canonical' href='https://example.com/x'><script type='application/ld+json'>"
                  '{"@context":"https://schema.org","@type":"FAQPage","mainEntity":[{"@type":"Question","name":"Q","acceptedAnswer":{"@type":"Answer","text":"A"}}]}'
                  "</script></head><body><h1>Beanie</h1></body></html>")
        page.eval_on_selector("#aud-run", "e => e.click()")
        page.wait_for_function("() => window.AUDIT.last().types.includes('FAQPage')", timeout=10000)
        faq = page.evaluate("() => window.AUDIT.last()")
        faq_note = [c for c in faq["checks"] if c["id"] == "faq"][0]
        check("the FAQ note says rich results were retired", "retired" in faq_note["detail"].lower() or "2026" in faq_note["detail"], faq_note["detail"])

        check("no JavaScript errors", not errors, errors[:3])
        (OUT / "v4-results.json").write_text(json.dumps({"checks": checks}, indent=2), "utf-8")
        browser.close()

    failed = [c for c in checks if not c["pass"]]
    print("\n%d checks, %d failed" % (len(checks), len(failed)))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())

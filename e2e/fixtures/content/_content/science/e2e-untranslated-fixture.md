---
# Test fixture, not content. It is loaded only when CONTENT_ROOTS names e2e/fixtures/content (npm run build:e2e,
# and the Playwright preview server), which also reads the fixture root's articles (E2E_FIXTURE_ARTICLES in
# src/lib/content/load.ts), never by `npm run build` or a deployment (assertFixturesNotDeployed), and the open data
# export never reads it (loadPublicContent). It is a published article that no language translates, so the
# English-fallback tests in e2e/i18n.spec.ts always have a subject (e2e/i18n-samples.ts). Never add a translation
# of it under content/i18n/.
title: "Test fixture: an article without a translation"
summary: "A test fixture that stands in for an article not yet translated. It exists only in the end-to-end test build, where every language other than English shows it in the English fallback."
date: "2026-12-14"
tags: [test-fixture]
datings:
  - method: documentary
    range: { earliest: "2000", latest: "2000", precision: year, circa: false }
    grade: A
    sources: [src.isro-faq]
entities: []
readingLevel: adult
review: { status: draft, author: test-fixture }
---

This article is a test fixture.
It cites a real source so that its citation resolves exactly as a real article's would [@src.isro-faq, FAQ page].

It links other pages of the site, [the record of Ashoka](/archive/person/ashoka) and [the archive](/archive), so the fallback test can check that links inside the English text lead to pages in the reader's language.

# bnn.dev

Personal website and blog of Bogdan Nikolov — zero dependencies, built with native Bun 1.5 APIs (`Bun.markdown`, `Bun.YAML`, `Bun.Image`, `Bun.build --compile --target=browser`, `Temporal`) and Chrome's Modern Web Guidance, deployed to Cloudflare Workers Static Assets.

## Commands

```bash
bun run dev
bun run build
bun test
bun run deploy
```

## Writing a Post

Add a Markdown file in `writings/<slug>.md`:

```markdown
---
title: "Post Title"
date: "2026-12-30"
excerpt: "Short summary."
tags: ["Systems", "Security"]
---

Content here...
```

`readTime` is calculated automatically when omitted, and `draft: true` keeps a post out of production builds (`INCLUDE_DRAFTS=1 bun run build` includes drafts).

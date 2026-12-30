# bnn.dev

Personal website and blog of Bogdan Nikolov. Built as a zero-dependency static site with Bun and deployed on Cloudflare Workers.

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

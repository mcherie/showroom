# AI Feedback Chatbot

An AI-powered customer feedback system where users chat with an assistant that qualifies vague requests into structured, actionable GitHub issues through guided conversation.

## What It Does

A chat interface where authorized users describe feature requests or bug reports. The AI acts as a project manager — it understands the app context, asks clarifying questions, searches for duplicate issues, and structures the feedback into a well-defined issue with title, type classification, acceptance criteria, and priority. Users review and edit before it becomes a GitHub issue.

```
New Request → Chat with AI → AI searches for duplicates
  → If duplicate found: shows existing issue details
  → If no duplicate: AI qualifies the request
  → User reviews/edits structured summary → Creates GitHub issue
```

## Implementation: Request Starter

This recipe was originally a 2,800-line implementation guide embedded in this template. That implementation now lives as its own production project: **[request-starter](https://github.com/rangle/request-starter)** — a plug-and-play Next.js module that integrates with Rangle's Feedback Hub.

Request Starter is built on top of this template and includes:

- **Stateless design** — no local database; all persistence through the Feedback Hub API
- **AI-powered qualification** — guided conversation with structured output (title, type, area, priority, acceptance criteria)
- **Sandbox-backed issue creation** — Claude agent analyzes the codebase via Vercel Sandbox to draft issues with implementation context
- **Portable library** — `src/lib/request-system/` has zero imports from env/analytics and can be copied into any Next.js 16 project
- **Client dashboard** — daily updates feed and Ask chat mode

### Getting Started

Choose one of two setup paths:

| Approach | When to use | Guide |
|----------|-------------|-------|
| **Fork and deploy** | You want a standalone admin app | [`setup_fork-and-deploy.md`](https://github.com/rangle/request-starter/blob/main/docs/setup_fork-and-deploy.md) |
| **Add to existing app** | You want to embed the chat system into your own Next.js project | [`setup_add-to-existing-app.md`](https://github.com/rangle/request-starter/blob/main/docs/setup_add-to-existing-app.md) |

Both guides include prerequisites, step-by-step setup, environment variable reference, and verification steps.

### Architecture Reference

- [`docs/working-documents/architecture.md`](https://github.com/rangle/request-starter/blob/main/docs/working-documents/architecture.md) — design principles and component overview
- [`docs/working-documents/api-contract.md`](https://github.com/rangle/request-starter/blob/main/docs/working-documents/api-contract.md) — full Feedback Hub API reference
- [`docs/environment-variables.md`](https://github.com/rangle/request-starter/blob/main/docs/environment-variables.md) — complete env var reference

### Key Dependencies

- **AI SDK v6** — `ai`, `@ai-sdk/openai` (with OpenRouter base URL)
- **Feedback Hub** — centralized request management and GitHub issue lifecycle
- **Vercel Sandbox** — codebase analysis for context-rich issue drafting

## When to Use This vs Building Your Own

**Use Request Starter** if you want the full Feedback Hub integration, sandbox-backed issue creation, and a proven chat qualification flow. It handles the hard parts (multi-step tool calling, streaming, status lifecycle, duplicate detection).

**Build your own** if you need a fundamentally different qualification flow, a different issue tracker (not GitHub), or want the AI chat without the Feedback Hub dependency. In that case, use this template as your starting point and reference Request Starter's `src/lib/request-system/` for patterns.

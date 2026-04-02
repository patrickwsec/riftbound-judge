# Riftbound Judge

An AI-powered rules judge for the Riftbound card game (the League of Legends TCG). Ask rules questions in plain English, optionally attach a photo of your board state, and get instant authoritative rulings backed by the complete Riftbound ruleset.

## Features

- **Rules Q&A** — Ask any rules question and get a direct ruling with cited rules
- **Board state photos** — Attach an image of your board and the judge will analyze it
- **Streaming responses** — Answers stream in as they're generated
- **Chat history** — Previous rulings are saved locally in your browser
- **Mobile-friendly** — Tap the camera button to photograph your board on mobile

## Tech stack

- [Next.js 14](https://nextjs.org/) (App Router)
- [Claude API](https://www.anthropic.com/) via `@anthropic-ai/sdk` — streaming with prompt caching
- Tailwind CSS

## Getting started

1. Clone the repo and install dependencies:

   ```bash
   npm install
   ```

2. Copy the example env file and add your Anthropic API key:

   ```bash
   cp .env.local.example .env.local
   ```

   Get a key at [console.anthropic.com](https://console.anthropic.com).

3. Run the dev server:

   ```bash
   npm run dev
   ```

   The app runs at [http://localhost:3030](http://localhost:3030).

## Project structure

```
app/
  page.tsx          # Chat UI
  api/judge/        # Streaming API route (calls Claude)
lib/
  rules.ts          # Complete Riftbound rules reference (injected as system prompt)
```

## Environment variables

| Variable | Description |
|---|---|
| `ANTHROPIC_API_KEY` | Your Anthropic API key |

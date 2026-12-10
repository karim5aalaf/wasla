# Wasla وصلة — AI sales assistant for WhatsApp

Wasla answers a store's customers on WhatsApp in Arabic and English. It recommends products from the real catalog, sends product photos, takes complete orders, and hands tricky chats to the team. Store owners run everything from a web dashboard: live inbox, orders, products, store policies and settings.

**▶ Live demo: [wasla-wheat.vercel.app](https://wasla-wheat.vercel.app)**: click *Open the live demo*, sign in with the pre-filled demo login, then chat with the assistant in **Try the assistant** (Arabic or English, text or voice). The demo store resets every night.

![Overview dashboard](docs/screenshots/overview.png)

## What it does

**For customers (on WhatsApp)**
- Chat in any language or dialect (Egyptian, Gulf or formal Arabic, English, Franco-Arabic). The assistant replies in the same one.
- Ask for products in their own words, like *"a black evening dress in M under $100"*. The assistant searches the catalog and sends photos with prices.
- Order inside the chat: size, colour, quantity, delivery address, a clear summary with delivery fee and total, then confirmation.
- **Send voice notes** instead of typing. The assistant listens, writes the message down for the team, and answers it.
- Ask "where is my order?", cancel an order, or ask about returns, delivery and payment.
- Ask for a person at any time.
- Get **one friendly reminder** a few hours after receiving a price summary without confirming (only inside WhatsApp's 24-hour window). Replying "confirm" places the order.

**For the store team (dashboard)**
- **Arabic or English dashboard** with a one-click switch; Arabic is fully right-to-left. Works on phones.
- **Alerts**: a sound, a desktop notification and a pop-up card for every new order and every chat that needs the team, even when the tab is in the background.
- **Live inbox**: every conversation in real time. Take over from the AI with one click, reply manually, hand back to the AI, add private notes. Voice notes can be played back next to their transcript.
- **Orders**: confirm, ship, deliver or cancel. The customer gets a WhatsApp message at each step (Arabic or English, matching the customer). Cancelling puts the stock back. CSV export.
- **Products**: add and edit with photo upload, hide items from the AI, low-stock filter. Import from **CSV/Excel, Shopify, WooCommerce or a WEARSO store** (my e-commerce project).
- **Knowledge**: store policies and FAQ the assistant answers from. It never invents a policy; if something isn't written, it hands the chat to the team.
- **Try the assistant**: a WhatsApp-style simulator to test everything without a phone number.
- **Overview**: revenue, orders, conversion, best sellers, AI reply time, how many chats the AI handled alone, and how many sales the basket reminders won back.
- **Settings**: store facts (currency chosen from a list, delivery fee, free-delivery threshold, delivery time, payment), assistant name, tone, language and extra instructions, voice notes and reminders on/off, AI provider, model and backup model, WhatsApp connection, team accounts with owner/agent roles.

## Screenshots

**A real voice note** (Google Gemini 3.5 Flash Lite): the customer asks out loud for a leather wallet for his brother. The assistant transcribes it, finds the wallet and sends its photo and price.

![A real voice-note conversation in the simulator](docs/screenshots/simulator.png)

**Arabic dashboard**, right-to-left, on desktop and on a phone:

| | |
|---|---|
| ![Arabic overview](docs/screenshots/overview-ar.png) | ![Arabic inbox on a phone](docs/screenshots/mobile-chat-ar.png) |

| Live inbox | Order details |
|---|---|
| ![Inbox](docs/screenshots/inbox.png) | ![Order](docs/screenshots/order.png) |
| **Products** | **Import products** |
| ![Products](docs/screenshots/products.png) | ![Import](docs/screenshots/import.png) |
| **Knowledge base** | **AI settings** |
| ![Knowledge](docs/screenshots/knowledge.png) | ![AI settings](docs/screenshots/settings-ai.png) |
| **WhatsApp connection** | **Landing page** |
| ![WhatsApp settings](docs/screenshots/settings-whatsapp.png) | ![Landing](docs/screenshots/landing.png) |

## How it works

```mermaid
flowchart LR
  C[Customer on WhatsApp] -->|message| M[Meta WhatsApp Cloud API]
  M -->|signed webhook| W[/api/webhook/whatsapp/]
  W --> DB[(Database)]
  W -->|after 200 OK| A[Assistant]
  A -->|system prompt + history + tools| L[Claude / OpenAI / Gemini]
  L -->|tool calls| T[Store tools]
  T --> DB
  A -->|photos + reply| M --> C
  D[Dashboard] <--> DB
```

1. Meta sends each customer message to the webhook. The request signature (`X-Hub-Signature-256`) is checked with the app secret, duplicates are ignored, and the customer sees blue ticks and "typing…".
2. The assistant loads the conversation history, the store facts and policies, and calls the chosen AI model with **8 tools**:
   `search_products`, `get_product_details`, `send_product_photos`, `quote_order`, `create_order`, `get_my_orders`, `cancel_order`, `handoff_to_human`.
3. Every price, size and stock number comes from the database through these tools. Orders are validated on the server (sizes, colours, stock) and stock is reserved in a transaction, so two customers can't buy the last item.
4. **The AI can't invent an order.** When it quotes a basket, the basket is saved on the server; on confirmation, `create_order` orders exactly that basket. Every reply is checked before it is sent: if it claims an order was placed or mentions an order number that doesn't exist for this customer, it is blocked and the AI is corrected once; if it still gets it wrong, the chat goes to the team. (This guard exists because a model did exactly that during testing.)
5. **Limits and outages:** when a provider is over its rate limit, Wasla waits as long as the provider asks and continues; if the main model stays busy, it switches to the **backup model**. Only if everything fails does the customer get a polite "a team member will reply" message and the chat moves to the team. A customer is never left without an answer.
6. Replies are converted to WhatsApp formatting (`*bold*`, bullets), and on the last allowed step the model must answer in words, so it can't loop on tools forever.
7. **Voice notes:** the webhook downloads the audio from Meta, Gemini or OpenAI transcribes it in the speaker's own dialect, and the transcript becomes the customer's message (Claude can't hear audio, so Wasla uses whichever Gemini/OpenAI key is saved).
8. **Basket reminders:** a timer checks every 5 minutes for baskets that were quoted but not confirmed. Each gets exactly one reminder, in the customer's language, only while WhatsApp still allows free messages. On serverless hosts, call `/api/cron/reminders` with `Authorization: Bearer $CRON_SECRET` instead.

## Tech stack

| | |
|---|---|
| App | Next.js 16 (App Router, Server Actions), React 19, TypeScript |
| UI | Tailwind CSS 4, Lucide icons, Recharts |
| Database | SQLite locally, [Turso](https://turso.tech) (libSQL) in production, Drizzle ORM with migrations |
| AI | Anthropic SDK (Claude), OpenAI SDK, Google GenAI SDK, behind one provider interface |
| WhatsApp | Meta WhatsApp Cloud API (official) |
| Auth | Email + password (bcrypt), signed HTTP-only session cookie (JWT), owner/agent roles |
| Languages | Own lightweight i18n: English and Arabic dictionaries (checked to have the same keys), right-to-left layout with logical CSS, system notes stored as keys so each reader sees their own language |
| Tests | Vitest (52 tests): store logic and search, AI tools, the full assistant loop with a scripted fake model, the order-claim guard, backup-model switching, rate-limit handling, voice-note transcription, basket reminders, translations, webhook parsing and signatures, CSV import and export safety, the sign-in limit, the public demo's limits and daily reset |

## Getting started

Requirements: Node.js 20 or newer.

```bash
git clone https://github.com/karim5aalaf/wasla.git
cd wasla
npm install
cp .env.example .env        # then set APP_SECRET (see the comment in the file)
npm run setup               # creates the database and the demo store
npm run dev
```

Open http://localhost:3000 and sign in with the `ADMIN_EMAIL` / `ADMIN_PASSWORD` from your `.env` (**owner@example.com / change-me-please** if you kept the example values; **demo@wasla.app / demo1234** if you left them empty). A second, staff account is included too: **nour@wasla.app / support1234** (agent role), so you can see what a team member who isn't the owner can and can't do.

The demo store is **WEARSO**: 41 clothing, watch and accessory products with photos, store policies, and 30 days of example conversations and orders.

### Connect an AI provider

Go to **Settings → AI assistant**, choose a provider, paste your API key, press **Test connection**, then **Save**.

| Provider | Get a key | Default model → backup |
|---|---|---|
| Google Gemini | aistudio.google.com/apikey (free tier) | `gemini-3.5-flash-lite` → `gemini-3.1-flash-lite` |
| Claude | console.anthropic.com | `claude-opus-5-5` → `claude-sonnet-5-5` |
| OpenAI | platform.openai.com/api-keys | set in Settings |

The **↻** button next to the model field lists the models your key can use. Keys are encrypted (AES-256-GCM) before being saved. Keys set as environment variables take priority.

**About Gemini's free tier** (measured while building this): replies take about 3 to 7 seconds with Flash Lite. The newest "Flash" models were much slower on the free tier (30 to 100 seconds), and the free quotas are small, for example 5 requests per minute per model, with a small daily cap on some models. One customer message uses 2 or 3 requests. The free tier is fine for demos and testing; a real shop should use a paid key. On the free tier Google may use the data to improve its products.

Then open **Try the assistant** and chat as a customer.

### Connect WhatsApp

1. In [Meta for Developers](https://developers.facebook.com), create an app of type **Business** and add the **WhatsApp** product.
2. From **WhatsApp → API Setup**, copy the **Phone number ID**. Create a **permanent access token** (Business settings → System users → Generate token with `whatsapp_business_messaging` and `whatsapp_business_management`). From **App settings → Basic**, copy the **App secret**.
3. In Wasla, open **Settings → WhatsApp**, paste these values, generate a verify token and save.
4. Back in Meta (**WhatsApp → Configuration → Webhook**), paste the **Callback URL** and **Verify token** shown in Wasla, then subscribe to the **messages** field.
5. Send a message to your number.

Meta needs a public HTTPS address, so this step works once the app is online (or through a tunnel such as Cloudflare Tunnel). Set `PUBLIC_URL` so WhatsApp can load product photos.

Good to know: replies to customers who message you first are free. WhatsApp only allows normal messages within 24 hours of the customer's last message; after that the inbox shows the reply as not delivered.

## Deploying

Any Node.js host works (Railway, Render, Fly.io, a VPS). Vercel works with a Turso database.

1. Create a database: `turso db create wasla` and set `DATABASE_URL` + `DATABASE_AUTH_TOKEN`.
2. Set `APP_SECRET`, `PUBLIC_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`.
3. Build: `npm run setup && npm run build`, start: `npm start`.

Uploaded product photos are saved in `data/uploads`; on hosts without a persistent disk, use photo URLs instead.

**Public demo mode:** set `DEMO_MODE=true` (before `npm run setup`, so the owner account is the demo login) to run Wasla as a public demo. Many visitors can share the demo login at once. In demo mode:
- the sign-in page shows the demo login, and AI settings, API keys, WhatsApp settings, team accounts and photo uploads are read-only;
- AI use is capped so one shared key can't be used up: `DEMO_VISITOR_MESSAGES_PER_HOUR` per visitor (default 20) and `DEMO_MESSAGES_PER_DAY` for everyone together (default 150);
- `/api/cron/reset-demo` (with `Authorization: Bearer <CRON_SECRET>`) puts the demo store back as it started. On Vercel, `vercel.json` runs it every night at 03:00 UTC. Give the AI key as an environment variable, because the reset also clears keys saved in Settings.

## Project structure

```
src/
  app/
    api/webhook/whatsapp/   WhatsApp webhook (verify + receive, signature check)
    api/conversations/      inbox API (list, messages, take over, reply)
    api/simulator/          test chats
    dashboard/              overview, inbox, orders, products, customers, knowledge, simulator, settings
    login/                  sign in / out
  lib/
    agent.ts                runs the assistant for a conversation (one run at a time per chat)
    ai/                     provider interface + Claude, OpenAI and Gemini adapters, tools, system prompt,
                            guard.ts (blocks invented orders, WhatsApp formatting)
    voice.ts                voice notes: save, pick an AI that can listen, transcribe
    reminders.ts            one reminder per unconfirmed basket (run by instrumentation.ts)
    i18n/                   English + Arabic dictionaries, translation helpers
    store.ts                catalog search, pricing, orders, stock
    whatsapp.ts             Cloud API client, webhook parsing, signature verification
    messaging.ts            saving and delivering messages (24-hour window aware)
    notifications.ts        order status messages to customers
    importers.ts            CSV, Shopify, WooCommerce and WEARSO importers
    settings.ts, crypto.ts  settings and encrypted secrets
  db/schema.ts              database tables
scripts/                    migrate, seed, screenshots
tests/                      Vitest tests
```

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the app in development |
| `npm run setup` | Create or update the database and load the demo store |
| `npm run db:seed -- --reset` | Wipe the database and reload the demo store |
| `npm test` | Run the tests |
| `npm run lint` / `npm run typecheck` | Lint and type-check |
| `npm run screenshots` | Re-take the README screenshots (needs Chrome or Edge and a running app) |

## Security

- WhatsApp webhooks are rejected unless the HMAC signature matches the app secret.
- API keys and WhatsApp tokens are encrypted at rest; the dashboard only ever shows the last 4 characters.
- Passwords are hashed with bcrypt; after 10 wrong passwords in 10 minutes sign-in pauses; sessions are HTTP-only cookies checked against the database on every request.
- Only the owner can change settings, API keys and team accounts; staff (agent) accounts see them read-only, and the server refuses their changes too.
- Customers' voice notes are private: only a signed-in team member can play them. Product photos stay public so WhatsApp can load them.
- The orders CSV export neutralises text that a spreadsheet would run as a formula (customer names and addresses come from customers).
- All dashboard actions check the session on the server, and every form input is validated with Zod.
- The assistant's tools can only read and change the current customer's own orders.

## Credits

Demo product photos are from [Unsplash](https://unsplash.com/license) (see `public/demo/products/CREDITS.txt`).

## License

**All rights reserved.** This code is published so you can see how I work. You may view it and run it locally to evaluate it, but not copy, reuse, resell or host it without my written permission. See [LICENSE](LICENSE).

Want something like this for your store, or a custom version? Get in touch through my GitHub profile: [karim5aalaf](https://github.com/karim5aalaf).

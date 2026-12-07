# Wayline

Wayline picks one London journey, shows where to go first and checks for changes while a trip is open. The animated example can run without live TfL access.

## Set up the TfL key

1. Sign up at https://api-portal.tfl.gov.uk/signup and apply for the 500 requests per minute product at https://api-portal.tfl.gov.uk/products.
2. Copy your subscription key. For local use, copy `.env.example` to `.env.local` and enter `TFL_APP_KEY=your_subscription_key`.
3. Keep `.env.local` private. The Vercel functions read `TFL_APP_KEY` on the server and send it to TfL as `app_key`.

`TFL_APP_KEY` is the only application environment variable. The code defaults to TfL's anonymous access tier when the variable is empty.

## Run locally

Use Node.js 24. Run `npm run dev`, then open `http://127.0.0.1:8421`. Restart the server after editing `.env.local`. Run `npm test` for the routing, status and function tests.

## Deploy to Vercel

1. Extract this folder and push its contents to a Git repository. Keep `package.json` and `vercel.json` at the project root.
2. Import the repository into Vercel. Use the **Other** framework preset. The included `vercel.json` serves `web/` and Vercel deploys the Node.js functions in `api/`. The frontend requires no build command.
3. In the project's **Settings → Environment Variables**, add `TFL_APP_KEY` as a sensitive variable. Select **Production** and **Preview** if you want preview deployments to use the key too.
4. Deploy or redeploy, then open `/api/status` on the deployed URL. A working connection returns JSON with a `lines` array. In the app, try a real station-to-station search and start a journey.

## TfL data

Vercel functions proxy TfL stop search, journey planning, line status, stop details, stop disruption reports and directional lookup. Wayline checks boarding and alighting stops against TfL stop identifiers and matches line and direction where TfL provides them. An unavailable feed or unconfirmed stop is shown in the app.

A journey tracks the last starting point or stop you confirmed. Enable **Use live location** to let Wayline request your position while the journey is open. TfL provides directions and route options from the selected starting point. Automatic updates require the page to be open and paused checks resume when you return to the tab.

For a standalone presentation demo, run `node scripts/export-demo.mjs`, open the resulting `wayline-demo.html`, choose **Bus only**, start the journey and simulate a stop closure.

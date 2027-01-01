# Fit Check

See your own clothes on a 3D figure with your proportions.

1. Answer a few short questions and get a realistic 3D figure you can turn all the way round.
2. If you like, add a selfie and the figure gets your face: its shape, skin, brows, facial hair and marks. After that you can also add a full-length photo, and the figure gets your proportions. Both are optional, and you can type or change any size yourself.
3. Take a photo of a garment. The garment is cut out of it, even when someone is wearing it, and Claude finds the type, colours, pattern, fabric and other details. You check and correct them.
4. The garment on the figure is your photo itself, with its own print, stitching and buttons, laid over a 3D shape. Move points on the photo if the match is off.
5. Tap clothes to put them on, and try them in other sizes and fits.

One photo cannot show everything. Without a photo of the back, the back is an estimate in the same cloth, and so are the sides and any part hidden by hair, hands or folds. The 3D shape is the closest ready-made one, changed to match the length, width and sleeves in the photo. Shoes and hats are drawn in their colour only.

The face is a close likeness, not a scan. Hair is the closest ready-made style, and the back and sides of the head are estimates. In a full-length photo, shoulders, arms and legs can be measured, but loose clothes hide the rest, so weight, chest, waist and hips are then marked as estimates.

Fit Check shows how clothes look. It does not tell you whether a garment will fit.

## Run it on your computer

You need [Node.js 22 or newer](https://nodejs.org). You do not need a Cloudflare account.

```bash
git clone https://github.com/PurneswarPrasad/fit-check.git
cd fit-check
npm install
npm start
```

The first time, the terminal prints a link that starts with `http://localhost:8787/#join=`. Open it to create your account. After that, open <http://localhost:8787> and sign in. Press `Ctrl+C` in the terminal to stop.

Your local account and photos stay on your computer, in the `.wrangler` folder. They are separate from the copy online. Deleting that folder deletes them.

### Turn on photo reading

Without keys, you can still add photos and fill in the details yourself. To have the photos read for you, open the `.dev.vars` file that `npm start` made and add your keys:

```
ANTHROPIC_API_KEY=your key from platform.claude.com
GEMINI_API_KEY=your key from aistudio.google.com
```

Then stop the app and run `npm start` again. Git ignores `.dev.vars`, so your keys are not uploaded. Never put them in any other file.

Claude reads each photo. Gemini is used only when Claude cannot, for example when the credit runs out. One key is enough. With Claude Sonnet, expect to pay roughly 1.5 to 2 US cents a photo.

### Common problems

| What you see | What to do |
|---|---|
| `Address already in use` | Another program uses the port. Run `PORT=8790 npm start`. On Windows PowerShell: `$env:PORT=8790; npm start` |
| Lost the first link, or forgot your password | Run `npm run owner-link` and open the link it prints |
| "The photo could not be read just now" | The terminal shows the reason, such as a wrong key or no credit |
| It does not open on your phone | The local copy works only on the same computer. Use the online copy on your phone |

## Put it online with Cloudflare

This uses Cloudflare Workers, D1 (accounts and wardrobes) and R2 (photos). The free plans are enough for a small group. R2 asks for a payment card even on the free plan.

```bash
npx wrangler login
npx wrangler r2 bucket create fit-check-photos
npx wrangler d1 create fit-check
```

The last command prints a `database_id`. Put it in `wrangler.jsonc` in place of the one there. It is not a secret. Changing it gives your local copy a new, empty database.

```bash
npx wrangler d1 migrations apply fit-check --remote
npx wrangler deploy
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler secret put GEMINI_API_KEY
```

The last two ask you to paste each key. `deploy` prints the address of your app. Make your owner account with that address:

```bash
npm run owner-link -- --remote https://app.YOUR-NAME.workers.dev
```

`YOUR-NAME` is the name on your Cloudflare account's workers.dev address. You can change it in the dashboard under **Workers & Pages**.

To invite someone, sign in, then choose **People and invitations** at the bottom of the wardrobe. To update the app later, run `npx wrangler deploy` again.

`npm run deploy:stored` is a second way to deploy, for places where the normal one cannot upload files. It keeps the app's files in an R2 bucket called `fit-check-app`, which you create first with `npx wrangler r2 bucket create fit-check-app`. Either way can replace the other at any time.

## Settings

These are under `vars` in `wrangler.jsonc`:

| Setting | Now | What it does |
|---|---|---|
| `CLAUDE_MODEL` | `claude-sonnet-5-6` | The Claude model that reads photos. `claude-haiku-5-5` costs less |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | The model used when Claude is not available |
| `PHOTOS_PER_PERSON_PER_DAY` | `15` | How many photos one person can have read in a day |
| `PHOTOS_PER_DAY` | `60` | The same limit for everyone together, which caps what you spend |
| `ITEMS_PER_PERSON` | `300` | How many of their own items one person can keep |

## Privacy

- Only invited people can create an account. Each person sees only their own figure, clothes and photos.
- Photos are made smaller in the browser before they are sent, which also removes hidden data such as where they were taken.
- Photos of clothes go to Claude, made by Anthropic. If Claude is not available they go to Gemini. On Gemini's free plan, Google may use them to improve its products, and people may review them. The app says this before anyone joins. Google requires its paid plan for apps offered to people in the EEA, the UK or Switzerland.
- Selfies and full-length photos never leave the device. The browser does all the work, and no AI service sees them. Only the finished face (its shape and a flat picture of the skin) and the sizes are kept, in the person's private account. **Remove my likeness** deletes them, and so does deleting everything.
- Cutting the garment out and placing it on the figure happen in the browser. The finished picture is stored with the other photos of that item.
- Anyone can delete a photo, an item or everything they have stored.

## How the code is laid out

| Path | What it holds |
|---|---|
| `public/` | Everything that runs in the browser |
| `public/app.js` | The screens |
| `public/view.js`, `body.js`, `cloth.js`, `sizes.js`, `garments.js` | The 3D figure, its proportions, how clothes hang, sizes, and the ready-made shapes |
| `public/you.js` | Turning a selfie and a full-length photo into the figure's face and proportions |
| `public/likeness.js` | Finding the face, reshaping the figure's head to it, and laying the photo's skin on it |
| `public/person.js`, `hair.js` | Turning typed and photo sizes into one body that could exist, and keeping long hair outside the back |
| `public/stature.js` | Reading proportions from a full-length photo |
| `public/photo.js` | Cutting a garment out of its photo and lifting its cloth and print |
| `public/real.js`, `fit.js` | Placing the photo on the 3D shape: following the garment's outline, matching it to the shape, and changing the shape's length, width and sleeves |
| `public/lib/vision/`, `public/data/clothes.tflite` | Finding only the clothes when someone is wearing them. This runs in the browser, so it costs nothing and sends nothing |
| `worker/index.js` | Accounts, wardrobes and photo storage |
| `worker/look.js` | Reading a photo with Claude, then Gemini |
| `migrations/` | The database tables |
| `tools/` | `npm start` and `npm run owner-link` |
| `tools/hair/` | Builds the two curtains hairstyles: `node tools/hair/curtains.mjs`, then `python3 tools/hair/strands.py` for the strands |
| `test/` | `npm test`: accounts, privacy, limits, photo reading, body sizes and edited figures, using stand-ins so it costs nothing |

## Credits

The body, clothes shapes and other parts come from free and open sources, listed with their licences in [`public/CREDITS.txt`](public/CREDITS.txt).

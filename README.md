# Q-Manager

Everything your names keep on QDN in one place, and the files of your groups. A Q-App for Qortal Hub and Qortal GO.

![Q-Manager on a computer and on a phone, in light and dark. All names and files are made up.](docs/q-manager.webp)

## What it does

- **Your files:** everything your names have published, private and public, in folders. Search, kinds, order, as tiles with a small picture of what is in them or as a list. Films, websites and other things published with other apps have a view of their own.
- **Files of your groups:** what the members put there, and who it is from. In a private group only its members can open them. In an open group everybody can.
- **Adding:** many files at once, for yourself, for everybody or for a group. The window says what it costs before you press the button. Photos lose their place, time and camera first, unless you switch that off.
- **Looking:** pictures, PDFs, films, sound, text and Markdown open inside the app.
- **Changing:** rename, move, pin to the top, replace with a newer version under the same link, delete.
- **Links:** copy a link that opens the file in a Qortal chat.
- Light and dark as in Hub, 12 languages, from a small phone to a large screen, with the keyboard too.

## Use it

Open Qortal Hub or Qortal GO, sign in, and open `qortal://APP/Q-Manager`. To publish you need a registered name and some QORT. In a normal browser the app shows made-up files, and nothing is published.

**Coming from version 0.2:** your files and links from before are there at the first start. The new version only reads what the old one kept. If your folders are only on this device, it offers to save them to QDN. Hub 3.1 starts every app with an empty storage, so folders that were never saved to QDN don't show there, and the app says so.

## Good to know

- **It costs 0.01 QORT** for each file, each newer version, each deletion and each saved list of names and folders. Hub or GO asks you before anything is published.
- **Private files are sealed before they leave your device.** Others can see that your name published something, when, and how large it is. They can't see what it is, its name or its folder. When it is for a group, they can see for which one.
- **A link to a private file carries its key.** Whoever has the link can open the file. The app says so when you copy one.
- **Names and folders** lie on QDN in a list that only your account can read, so they are the same on all your devices. Changes wait on the device, sealed, until you add the next file or tap Save.
- **Deleting can't be undone.** QDN then holds one byte in the place of the file. Whoever saved the file before still has it.
- **Keep the app open while it publishes.** If it is closed in the middle, it says at the next start what is missing, and sends only that.
- **Large files:** up to 2 GB. Private files above 50 MB (16 MB on a phone) have no link that opens in a chat yet. A newer version of one goes out as a new file with a key of its own, and then the old one is deleted. That costs 0.01 QORT more, and Hub or GO asks you twice.
- Raw photos, HEIC pictures and films keep what the camera wrote into them. The app names them before you publish.
- Keep another copy of anything you can't lose.

## Build it

You need Node 22.13 or later with npm.

```bash
npm ci
npm run dev      # http://127.0.0.1:5173/ with made-up files
npm test
npm run lint
npm run build    # writes dist/, the folder to publish as an APP
```

A new version has its number in `package.json`, all that changed in `CHANGELOG.md`, and what people should know in `src/news.ts` and the texts: the app shows that when somebody taps its version. A test holds them together.

`npm run screens`, `old-data`, `saving` and `many` try the built app in a real browser, with a made-up QDN and a made-up Hub. Nothing reaches a node. They need Playwright's Chromium: `npx playwright-core install chromium-headless-shell`.

- [docs/PLAN.md](docs/PLAN.md): how the data lies on QDN, and why.
- [docs/OLD-FAULTS.md](docs/OLD-FAULTS.md): the 49 faults of version 0.2.7, and the tests for them.
- [CHANGELOG.md](CHANGELOG.md): what changed.

The licences of the libraries that are built in are in `licenses.md` of each build.

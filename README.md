# Second brain app

A small web app for markdown notes kept in a private GitHub repo. Five tabs: Today, Feed, Goals, Ideas and Notes. Works offline and has no server of its own.

This repo holds only the app. Notes load on a device after its owner enters a GitHub key there, and the key is sent only to GitHub.

- `store.js`: device storage and syncing
- `lib.js`: merging and text formats
- `md.js`: markdown display
- `app.js`: screens
- `notes.js`, `editor.js`, `graph.js`: the Notes tab
- `vendor/`: CodeMirror 6 and KaTeX (both MIT), bundled with esbuild from npm
- `sw.js`: offline copy of the app. Change `V` on every release

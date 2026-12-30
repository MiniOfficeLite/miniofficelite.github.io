# Office Lite

A lightweight office suite for small businesses that runs in the browser: spreadsheet, documents, PDF and image editing. No account and no server. Files stay on the device.

## Run it
- Hosted: serve this folder from any static web host over HTTPS (GitHub Pages works). The app can then be installed and used offline.
- Local: open `index.html` in a current Chrome or Edge. Installing and offline updates need the hosted version.

## Back up your work
AutoSave keeps drafts inside the browser. Clearing browser data deletes them, so save important files to disk.

## Releasing a change
1. If you edited an inline `<script>` in `index.html`, run `python3 tools/update-csp.py`.
2. Raise the build number in **both** `sw.js` (`build`) and the `office-lite-build` meta tag, or installed copies will not update.

## Third-party software
PDF.js 6.5.438 and pdf-lib are bundled inside `index.html` with their license texts. `marked` (Markdown) is included inline.

## Full view
**Full view** (top left of each editor) shows only the content, for reading. The floating square, or Esc, returns to editing. The square can be dragged aside.

## Touch screens
- Spreadsheet: press and hold a cell or header, then drag to select. Drag the green dot to adjust. Press, hold and lift to open the Edit menu.
- Phones: the **Tools** button shows or hides the extra header buttons.

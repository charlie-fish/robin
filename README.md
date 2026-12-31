# Robin · SuperPanel editor

Create, compare and back up model railway programmes in a browser. This first release edits the data only. It does not run commands, connect to hardware or implement the SuperPanel transfer protocol.

## Standalone downloads

**Windows single file** — [Download SuperPanel.html](https://robin-superpanel-test.luxebrush16.chatgpt.site/SuperPanel.html), save it in a permanent folder and open it in a browser. The editor, font and icons are embedded in that file. There is no setup or sign-in. Use **Save file** to keep separate layout backups. Browser storage for a local file can change when you move or rename it.

**Windows x64 with local accounts** — Extract the full Windows package and double-click **Start SuperPanel.cmd**. Keep its window open while you work. The launcher opens [the editor](http://127.0.0.1:3000) in your default browser. Press **Ctrl+C** in that window when you finish. The Windows package includes Node.js. If using a source checkout instead, install [Node.js 24 LTS or newer](https://nodejs.org/) first.

The launcher stores the database at `%LOCALAPPDATA%\Robin SuperPanel\robin.sqlite`. It binds to the local computer only. If port 3000 is already in use, stop the previous instance or start the server manually with another port.

## Open on iPhone or iPad

1. Open [the on-device editor](https://robin-superpanel-test.luxebrush16.chatgpt.site/standalone/) in Safari. From a self-hosted site, use the `/standalone/` path over HTTPS.
2. Choose **Share → Add to Home Screen**. Leave **Open as Web App** enabled if offered, then tap **Add**.
3. Launch **SuperPanel** from the new icon while online. Wait until the top bar says **Ready offline**. You can now open and edit layouts without a connection. If the page says **Online only**, tap that message for help.

The Home Screen editor saves one working layout locally and never contacts the account service. Safari and the installed app can have separate storage. **Save file** in your original editor and **Open file** in the new one to transfer a layout. On iOS use Files to locate backups. Keep copies outside the app because clearing browser data or removing the app can delete stored layouts. The usual shared website still supports sign-in.

## Edit a layout

- **Riverside Junction** is editable example data in a new browser. Choose the layout name, then **New layout**, to start blank. The same menu contains layout details, reset and the example loader.
- Guest edits stay in this browser on this site. Anyone using that browser profile can see them. Clearing site data or closing a private window can remove them. Choose **Sign in → Create an account** to save to SQLite. A new account starts blank unless you select the guest copy option. The original guest copy stays in the browser.
- Each account has one working layout. Sign in to retrieve it. Use the account menu to update contact and panel details, change the password, sign out or permanently delete the account and its working records. Keep login and file passwords safe. There is no email recovery service.
- Select an input by number, search by title, or use a Low or High count in the index. Select the title pencil for a 30-character title and notes. Click **Mode** to see all four behaviours. Polling follows configuration.
- Choose a step and a command, set its values, then **Apply command**. The editor advances automatically. On phones, tap the next step to open its editor. **Mirror** writes the last command at the same position on the other side, reversing accessory positions and function states. On a phone reopen the editor to mirror.
- The step toolbar inserts above, duplicates or deletes the selection. Insertion drops the last step. A CV occupies two adjacent steps and is edited as a unit. A pair that would straddle the end is cleared on insertion. Delete shifts later steps up and pads the end with No operation.
- The two input panels always appear side by side. Choose each input number and state independently. Selecting a step highlights its panel. The input index and step editor act on that panel. The three dots beside Low and High open copy, swap and clear actions. Copy and swap include the title, notes and input mode. Clear preserves the mode. All three preserve the physical polling assignments.
- To select rows, click the first step and Shift-click the last step in the same panel. You can select in either direction, Shift-click the same step for one row or extend with Shift and the arrow keys. Press Escape to leave range selection. On a touchscreen, use **… → Select rows** and the highlighted toolbar.
- **Ctrl+C** copies the selected rows. **Ctrl+X** asks for confirmation before copying and replacing them with No operation. Later steps stay in place. Select a destination step in either panel and press **Ctrl+V** to review and confirm the overwrite. On Apple keyboards use Command in place of Ctrl. One undo reverses the whole cut or paste.
- The clipboard holds only the selected commands and their values. A paste stops at step 20 and skips a CV if its two rows will not fit. Selecting either half of a CV includes both rows when copying or cutting. The paste warning identifies any adjacent CV row that will also be cleared.
- Use **Configuration** for the eight panel settings and the default speed range. Assign outputs before using Drive output. Remove any commands referencing an output before deassigning it. A CAB address of zero is a potential hardware reset and has no reset effect in this editor.
- **Start of Day** is off initially. Choose a mode to enable editing its table. Modes 4 and 5 for individual startup entries are available only for outputs.
- With a step focused, use the arrow keys, Home, End and Enter. Ctrl or Command with Z undoes an edit, Shift+Z redoes it and S exports a file. Up to 35 changes are retained for undo in the current editing session.
- **Save file** exports a complete versioned JSON layout without account, login or contact records. Optional file passwords enable AES-GCM encryption with PBKDF2-SHA-256. Encryption needs HTTPS or localhost. Where supported, choose the destination with the save picker. Otherwise use browser downloads. Browsers normally disclose the file name only. **Open file** validates before prompting to replace the current layout.
- Wait for the saved status before closing. If another session has saved a newer revision, export your local edits to a separate file before reloading. Open the file again only if you intend to replace the newer layout.

## Run from source

Use a current Node.js 24 or later with built-in SQLite. The runtime has no third-party packages and the browser uses local assets. There is no install or bundling step.

```sh
npm start
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). Static assets are cached in the server process. Restart after changing them.

## Build the optional downloads

Create the single HTML file using a temporary esbuild browser bundle. The final file requires no packages.

```sh
npm exec --yes --package=esbuild@0.27.3 -- esbuild public/app.js --bundle --platform=browser --target=es2020 --minify --outfile=portable-app.js
node scripts/portable.mjs portable-app.js SuperPanel.html
```

To make the Windows x64 ZIP, download [the official runtime archive](https://nodejs.org/dist/v24.24.0/node-v24.24.0-win-x64.zip) and run the packaging script with Python 3.11 or later. It verifies the archive checksum and includes the runtime licence. The package excludes working databases.

```sh
python scripts/package-windows.py node-v24.24.0-win-x64.zip SuperPanel-Windows-x64.zip
```

## Server settings

| Environment variable | Default for npm start | Purpose |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | Network interface to listen on |
| `PORT` | `3000` | HTTP port |
| `ROBIN_DB` | `data/robin.sqlite` | SQLite file location, including the file name |
| `SECURE_COOKIE` | unset | Set to `1` behind an HTTPS proxy to require secure cookies |

For a private hosted deployment run a single persistent Node process behind an HTTPS reverse proxy. Restrict access to intended users. Registration is open to everyone who can reach the app. This release does not provide email verification, account recovery, public registration moderation or a management console. The database contains unencrypted layout and profile records. Limit filesystem access, keep the database outside `public/` and back it up with SQLite's backup facility or while the server is stopped. Do not commit database files.

## Data model and compatibility decisions

[server/schema.sql](server/schema.sql) defines related tables in one SQLite database so changes can be committed atomically. The server generates owner IDs. Passwords are salted and hashed with scrypt. Sessions use hashed random tokens and expire after seven days. Account validity and expiry are server-controlled.

| Table | Per account or layout | Contents |
| --- | --- | --- |
| `users` | 1 | Login, profile, contact details, forum membership, panel details, validity and dates |
| `sessions` | 0 or more | Session token hash, owner and expiry |
| `datasets` | 1 | Portable layout ID, name, file metadata, dates, panel version, speed, startup settings and save revision |
| `inputs` | 100 | Low and High rows for inputs 1–50, titles, comments, mode, startup entry and used count |
| `steps` | 2,000 | 20 positions per state, command and two operand columns. The first stores a JSON scalar and the second stores any remaining arguments as an array |
| `configuration` | 8 | Ordered settings for CAB, unused range, interrupt, programming CAB limit, outputs, LED, monitor and post-command delay |

The portable layout ID is scoped by owner so separate users can import the same file. Input mode and startup entry apply to the physical input and are stored consistently on both rows. Notes can differ between Low and High. Removing an input programme restores End at step 1 and No operation at steps 2–20. Used counts exclude both. The last panel update remains unset.

[public/model.js](public/model.js) is the shared validator. [public/edit.js](public/edit.js) handles edits. The field rules follow the supplied GUI proposal where limits differ. The decisions below should be checked against the intended firmware before any transfer work.

- The macro range is 1–255. F0 is available alongside F1–F28 because it appears in the hardware menu. Locomotive addresses remain strings to preserve long addresses such as 0127. Zero means broadcast.
- CV numbers use 1–999 and CV data uses 0–231. Signals use addresses 1–2044 and aspects 0–31. Register additions accept signed values from −15 to 15. No device-specific binary conversion is performed.
- Start of Day defaults to mode 0 as recommended for the interface. When automatic addition is enabled, programming either side adds the input. Newly assigned outputs are also added. Existing programmes are not scanned retroactively. This differs from the manual's description of automatic addition for inputs with both sides populated.
- Inputs 48–50 are virtual. The first output sets a contiguous output range through 50. Physical outputs reserve the matching unused range. Raising the first output does not restore polling automatically. The GUI's 0–50 input selectors are retained. Check physical limits before building device support.

## Verification

```sh
npm test
```

For optional browser integration tests, install Python and Playwright in a development environment and run the following from the repository root.

```sh
python -m pip install playwright
python -m playwright install chromium webkit firefox
python test/browser.py
python test/standalone.py
```

The browser suite uses a temporary SQLite database and isolated browser contexts. A specific engine can be selected, for example `python test/browser.py webkit`. Set `CHROMIUM` to use an installed Chromium executable. Engine tests and responsive viewport checks do not constitute physical device or firmware verification.

The local [Inter](licenses/Inter.txt) font and [Lucide](licenses/Lucide.txt) icons are distributed under their respective licences.

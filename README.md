# Drum Trainer

Windows desktop app that will compare what you play on an electronic drum kit with a Guitar Pro
tab. For now it shows and records what the module sends over USB-MIDI. The app's screens are in
Brazilian Portuguese.

## Set up the computer (once)

1. Put this folder in `D:\projects\drum-trainer`.
2. Open PowerShell **as administrator** and run:

   ```powershell
   cd D:\projects\drum-trainer
   powershell -ExecutionPolicy Bypass -File scripts\setup-environment.ps1
   ```

3. Create the PostgreSQL administrator password when the script asks, and keep it safe.

Node.js, Git, PostgreSQL and caches go to `D:\dev`. If port 5432 is already in use, add
`-PostgresPort 5433`.

## Open the app

Double-click `start.cmd`. The first run downloads the dependencies.

## Record the kit

1. Turn the module on and plug in the USB cable. The status should change to **Conectada**.
2. Click **Gravar**, pick a piece and hit it 5 times softly and 5 times hard.
3. Repeat for the other pieces. For the hi-hat, also record the pedal on its own.
4. Click **Parar e salvar**. The file goes to `D:\apps\drum-trainer\data\recordings`.

## Module profiles

`profiles/aroma-tdx15s.json` says which piece each MIDI note is and how to spot double triggers.
It was built from a real recording, kept in `tests/fixtures`. The TDX-15S sends the same note for
a half-open and an open hi-hat, and for the ride and its bell, so the app cannot tell them apart.

## Development

In a Command Prompt, run `env.cmd` first to use Node.js and the caches on `D:\`.

| Command | Purpose |
|---|---|
| `npm run dev` | Open with hot reload |
| `npm test` | Run the tests (no kit needed) |
| `npm run typecheck` | Check the types |

App data lives in `D:\apps\drum-trainer\data`. Set `DRUM_TRAINER_DATA` to use another folder.
The `.env` file holds the database password and must not be shared.

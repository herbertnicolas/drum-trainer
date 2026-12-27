# Drum Trainer

Windows desktop app that will compare what you play on an electronic drum kit with a Guitar Pro
tab. For now it plays a metronome, scrolls a fixed rock beat and judges each hit in real time. It
can also show and record what the module sends over USB-MIDI. The app's screens are in Brazilian
Portuguese.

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

Double-click `start.cmd`. It downloads the dependencies on the first run and whenever they change.

## Practice

1. Turn the module on and plug in the USB cable. The status should change to **Conectada**.
2. Click **Calibrar** and hit the snare on each of the 16 clicks after the count-in. Do this once
   for each audio output.
3. Click **Começar** and play along. Hit each note when it reaches the target.

A hit within 50 ms is right, and within 100 ms it is early or late. The limits are in
`src/core/evaluator.ts`. The score is the share of right notes, with extra hits counting against
it, and the levels are in `src/core/levels.ts`. **Latência** is the time from the MIDI event to
the frame that shows it; it does not include the module's own delay.

**Som da bateria** plays each hit through the computer. Turn it off if you listen to the module,
or you will hear every hit twice. The samples come from FluidR3 GM (MIT license, see
`src/sound/samples/LICENSE.txt`).

Finished sessions go to PostgreSQL, with every hit and the result of every note. If the database is
off, they wait in `D:\apps\drum-trainer\data\pending-sessions` and are sent when it is back.

What comes next is in [docs/roadmap.md](docs/roadmap.md).

## Record the kit

1. Open the **Monitor** tab.
2. Click **Gravar**, pick a piece and hit it 5 times softly and 5 times hard.
3. Repeat for the other pieces. For the hi-hat, also record the pedal on its own.
4. Click **Parar e salvar**. The file goes to `D:\apps\drum-trainer\data\recordings`.

## Database

The app reads `DATABASE_URL` from the `.env` in this folder, created by the setup script, and
applies the migrations in `electron/db/migrations` by itself. To change the tables, add a new
migration and list it in `electron/db/database.ts`; never edit one that was already released.

## Module profiles

`profiles/aroma-tdx15s.json` says which piece each MIDI note is and how to spot double triggers.
It was built from a real recording, kept in `tests/fixtures`. The TDX-15S sends the same note for
a half-open and an open hi-hat, and for the ride and its bell, so the app cannot tell them apart.

## Development

In a Command Prompt, run `env.cmd` first to use Node.js and the caches on `D:\`.

| Command | Purpose |
|---|---|
| `npm run dev` | Open with hot reload |
| `npm test` | Run the tests (no kit needed). The database tests use `DATABASE_URL_TEST` from `.env` and are skipped without it |
| `npm run typecheck` | Check the types |

App data lives in `D:\apps\drum-trainer\data`. Set `DRUM_TRAINER_DATA` to use another folder.
The `.env` file holds the database password and must not be shared.

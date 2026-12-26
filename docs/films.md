# How-to films

Short films that show Rotera in use. A script and a scenario make each one, so when the app changes the film can be
made again. Everything runs headless and no window opens.

| Film | Title | Example |
|------|-------|---------|
| `rotera-0-what` | What is Rotera? | Spray Can With Markers |
| `rotera-1-first-project` | Your first project | Tower 2 |

## Commands

| Command | What it does |
|---------|--------------|
| `npm run films -- check` | Checks that every script matches its scenario, its stored voice and its finished film |
| `npm run films -- record <film>` | Runs the scenario and keeps the frames of its filmed steps |
| `npm run films -- compose <film>` | Makes the mp4 from the frames, cards, captions and voice |
| `npm run films -- clean <film>` | Deletes the film's frames and work files, and keeps the mp4 |
| `npm run films -- voice-prune` | Deletes stored takes that no film uses |

`record` and `compose` take several names, or every film when none is given. `compose --no-voice` makes a silent draft,
which is the way to look at the picture before asking for a voice.

They need `ffmpeg`, `ffprobe` and Python with Pillow on the PATH. `FFMPEG`, `FFPROBE` and `PYTHON` point to other copies.
Films and work files go to `F:/scratch/rotera-films/<film>/`, or to the folder in `ROTERA_FILM_OUT`. They are never in git.

## A film

`scripts/films/<film>.film.json` is what the film says: a title and one caption per step. Captions are plain English.
`scripts/films/scenarios/<film>.ts` is what it does: the same steps as Playwright code, in the same order.

- A step that the scenario has and the script does not name runs unfilmed. Use it to prepare the project or turn a view.
- Move the pointer with `Actor` only. It glides, so the viewer can follow. `page.mouse` jumps.
- Check every click with `check(...)`: that the point landed where it should, that the panel opened, that the length is the
  one the caption says. A failed check stops the recording and saves `failed.png` in the film's folder.
- Shared steps (open a photo, open a list, solve) are in `scenarios/steps.ts`. The browser and the server come from
  `scripts/app-driver.ts`, which the screenshots use too.
- The shipped examples are already solved. `clearSolution` takes the solution away, so that a film can solve them.
- The caption covers the bottom of the picture. Keep what matters above it.

A shot lasts as long as its caption takes to say and to read. If the action takes longer than that, its longest waits are
cut first. `holdS` holds the result longer.

## Captions

Captions are drawn into the picture, each while its line is spoken. The mp4 also holds them as a subtitle stream that is
off until the viewer turns it on. ffmpeg marks that stream as on, so `film-mp4.ts` clears the mark, and a test covers it.

## Voice

Gemini TTS speaks the title and all captions in one take, so the voice stays the same through the film. The take is cut
at its long pauses. The takes are in git as Opus, in `scripts/films/voice/`, named by a hash of their text and voice
settings. A film whose text is unchanged never calls the service.

Changing any caption needs a new take of the whole film. That needs the API key in `C:/Dev/Credentials/Gemini.credentials`,
or in the file `GEMINI_CREDENTIALS` names. Never print or commit it. If a take can't be cut, it is asked for again, up to four
times. Every request is logged in `voice/requests.jsonl` in the output folder.

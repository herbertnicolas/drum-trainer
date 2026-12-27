# Roadmap

Code, comments and docs are in English; the app's screens are in Brazilian Portuguese.

## Milestone 1: end-to-end slice

- [x] 1.0 Environment on `D:\`
- [x] 1.1 Base project with tests
- [x] 1.2 MIDI connection, monitor and recording
- [x] 1.3 TDX-15S profile
- [x] 1.4 Metronome, single clock and calibration
- [x] 1.5 Evaluator
- [x] 1.6 Lanes with a fixed beat and latency meter
- [x] 1.6b Levels, results screen and drum sounds played by the app
- [ ] 1.7 Save sessions to PostgreSQL

## Milestone 2: play a Guitar Pro song

- [ ] 2.1 Check alphaTab against real files
- [ ] 2.2 Importer: percussion to pieces, ticks to milliseconds
- [ ] 2.3 Open a file and pick the drum track
- [ ] 2.4 Backing track without the drums
- [ ] 2.5 Lanes with the whole song

## Milestone 3: real practice

- [ ] 3.1 Speed from 50% to 100%
- [ ] 3.2 Loop a section, with count-in
- [ ] 3.3 Metronome and track volumes
- [ ] 3.4 Summary by piece and bar
- [ ] 3.5 History by song
- [ ] 3.6 **Animated drummer.** A character plays the kit in time with the song, as a visual guide.
  - Driven by the same expected notes as the lanes, on the same clock, so it needs no data of its
    own and works for any song.
  - Each stroke has to start before its note, so that the stick lands exactly on the beat.
  - Needs a sticking rule: which hand plays each note, and the feet for the kick and hi-hat pedal.
  - Must not add latency to the judging of hits. Can be turned off.
  - To decide: 2D or 3D, front or drummer's view, beside the lanes or in place of them.

## Milestone 4: other modules and installer

- [ ] 4.1 "Hit each piece" wizard to create a profile
- [ ] 4.2 General MIDI default profile
- [ ] 4.3 Preferences saved in the database
- [ ] 4.4 Windows installer

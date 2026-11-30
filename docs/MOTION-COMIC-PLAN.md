# Motion comics: templates and handoff

2026-11-29. Status: **slices 0 and 1 built** (see BUILD-STATUS.md); the rest is a proposal. Written so it survives the coming UI overhaul: the data
and exporters come first, the screens last.

## What exists today

- **Export → Export files → Apps & games → Motion comic (.2dope)** (`io/to2dope.ts`, `io/exports.ts`).
  A comp per page, a layer per panel and balloon, and a camera that shows each page, then moves
  panel to panel. Options: frame, dpi, seconds per panel, fps, live or image balloons.
- It passes the current 2Dope project validator (`to2dope.test.ts`, 8 tests, run 2026-11-29).
- **Never checked by eye:** no one has opened an export in the 2Dope app and played it.

What it cannot do yet:

| Gap | Effect |
|---|---|
| One fixed camera recipe | every comic moves the same way |
| Panel transitions (Layout → Rhythm) are ignored | the pacing you planned is lost |
| Background art is flattened into each panel | no parallax |
| Balloons only appear | no typewriter, pop or shake |
| Nothing about motion is saved on the book | no per-panel choices |
| No preview or video in inkflo | you need another app to see it |

## The idea: three separate things

1. **Cues** (saved on the book): what happens on each panel. Absent means "use the template".
2. **Template** (plain data): a named recipe that fills in the cues you did not set.
3. **Targets** (exporters): the same resolved cue list written for each destination.

```
book + template  ->  motion plan (resolved, plain JSON)  ->  .2dope | motion pack | web player
```

Cue vocabulary for v1, kept small: camera `hold`, `push`, `pan`, `cut`, `fade`; balloon `appear`,
`pop`, `type`; panel `shake`. No keyframe timeline.

### Starter templates

| Template | Feel |
|---|---|
| **Guided read** | today's behaviour: whole page, then panel to panel |
| **Rhythm** | uses your transitions: moment = hold, action = quick push, scene = cut, aspect = slow pan |
| **Webtoon scroll** (not built) | vertical frame, steady downward camera, balloons pop as they arrive |
| **Quiet** | long holds and fades |

## Getting it into other programs

| Target | What we would send | Confidence |
|---|---|---|
| **2Dope** | `.2dope` (exists) | format validated; playback unchecked |
| **Anything** | **Motion pack:** a zip of layer PNGs, `motion.json` (layers, timing, camera) and a read-me | we control it |
| **Procreate Dreams** | PNG layers or video; it documents `.procreate`, not PSD, for layered import | layered handoff unlikely |
| **Moho** | layered PSD (exists, art only) | forum users say it imports well in 13.5+; untested |
| **After Effects** | motion pack plus a small import script | not researched |
| **Video (MP4/WebM)** | rendered in the browser | needs an encoder dependency; later |

Moho has not been studied with REA (it is queued in [REA-QUEUE.md](REA-QUEUE.md)). Dreams has:
[research/dreams-1.0.15-motion.md](research/dreams-1.0.15-motion.md) supports a cue list with a
collapsible strip, not a timeline.

## Build order

| # | Slice | Needs UI? | Done when |
|---|---|---|---|
| 0 | Play today's export in 2Dope and fix what looks wrong | no | a two-page book plays correctly |
| 1 | Motion plan + templates as pure data; `.2dope` is written from the plan | one dropdown | Guided read gives the same output as today |
| 2 | Motion pack export | one button | the zip rebuilds the page from its layers |
| 3 | Web player (`motion.html`), also added to the Publish Kit | small | plays from disk and a sub-folder |
| 4 | Per-panel cues, saved on the book | **yes: wait for the overhaul** | undo, reload, export |
| 5 | Video export | small | an MP4 or WebM that plays |

Slices 1–3 are safe to build before the overhaul. Slice 4 should wait for it.

## Polish that also survives a UI overhaul

- `npm run build` fails on the main PC ("Access is denied"); it passes in CI.
- `docs/CLAUDE-NEXT.md` and the milestone table in `BUILD-STATUS.md` are out of date.
- Real-device checks: [qa/TOUCH-CHECKLIST.md](qa/TOUCH-CHECKLIST.md), a hosted Publish Kit site, Safari.

## Questions

1. Where must a motion comic end up first: 2Dope, a web page, or a video?
2. Sound in v1, or silent?
3. Which other programs matter most to you or your students?

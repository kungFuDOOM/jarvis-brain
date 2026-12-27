# Jarvis Brain

A holographic HUD that simulates Jarvis, the lead bot for kungFuDOOM, and 36 teammate bots around it. One offline page: open `index.html`.

Everything on screen is simulated. No live data, no network requests.

## Using it

- Drag to orbit, pinch or scroll to zoom. The view turns slowly by itself and resumes a few seconds after you let go.
- Tap a bot (or its label) for its info card. On desktop, hover previews and click pins. Tap empty space to close.
- The group buttons isolate one group. Mind Place shows the crew that plans together: Jarvis, Mind Place, ClaudeBot and p-cBot.
- Roster lists every bot. Arrow keys step through bots, space pauses, Escape closes.
- The strip is one thought cycle: one task per bot. Drag it to scrub.

## Rebuilding

```
npm install
npm run build     # writes index.html
npm run watch     # rebuilds on save
npm run check     # model, roster, copy and privacy checks
```

`tools/build.sh` does the install and the build in one step.

| File in `src/jarvis-brain` | Job |
|---|---|
| `roster.js` | Bots, groups, roles, activity lines. Edit this to change the roster |
| `model.js` | The thought cycle: every readout is a pure function of one number |
| `layout.js` | Orbits for tall and wide screens, designed in screen pixels so bots stay evenly spaced and clear of the core |
| `icons.js` | One line icon per bot |
| `shaders.js`, `stage.js` | The 3D scene, bloom, camera, quality tiers |
| `labels.js` | Label placement with collision avoidance |
| `hud.js`, `style.css`, `index.html` | Panels, info card, roster sheet, responsive layout |
| `main.js` | State, input, boot intro, the frame loop |

Add `?q=0` to `?q=4` to pin a quality tier, or `?noboot` to skip the intro.

three.js is MIT. Chakra Petch and JetBrains Mono are under the SIL Open Font License, see `src/fonts`.

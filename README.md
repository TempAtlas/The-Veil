# The Veil - website

The game's site: About, Docs (trainers, wild Pokémon, items, changes from Emerald), a damage calculator, and the
patcher page. It's a plain static site with no build step. GitHub Pages can serve it straight from the repo root
(the `.nojekyll` file is there so Pages doesn't touch it).

**This repo never holds a ROM, a save or a patch.** `.gitignore` blocks them, and the pre-commit hook in
`tools/check-no-roms.sh` refuses any that get staged anyway. Run `sh tools/install-hooks.sh` once after cloning. The
patch is added deliberately at launch. Until then the patcher page says "Coming soon".

## Updating the data

Everything under `data/` and `maps/` is generated from the game by the build repo, and sealed there by floor:

```
python3 tools/editor/build_data.py
python3 tools/scripts/site_from_game.py BASE
python3 tools/scripts/site_maps_from_game.py
node tools/scripts/site_lock.js
bash website/tools/stamp-version.sh
```

- `data/game.json`: species, moves, abilities, items, and what the calculator needs to read a save.
- `data/open.json`: Floor 1 and the changed species.
- `data/v/*.dat`: the other floors, encrypted (AES-GCM), with their map pictures. Some of the files are filling.
- `data/keys.json`: what a floor's code or the password for everything opens (PBKDF2). Some of the slots are filling.
- `assets/icons.png`: every species' party icon, from the game's own graphics.

The codes, the keys and the open data stay in the build repo. Never copy them here. The lock keeps spoilers away from
players; a five-letter code won't stop somebody who sets a computer on it.

## Previewing locally

The pages load their data, which browsers won't do from a `file://` page, so serve the folder:

```
node tools/serve.js
```

Then open http://localhost:8080.

## Tests

```
node tests/engine.test.js
```

This checks the damage engine against figures worked out by hand: stats, rolls, immunities, Skill Link,
Technician, crits, screens, Eviolite, Weather Ball, Low Kick, the Veil's retyped starters, and the field extras
(Friend Guard, Power Spot, Battery, Charge, Foresight, Magic Room, Wonder Room).

```
node tests/save.test.js [path/to/file.sav]
```

This reads a real save with `assets/save.js` (the party and every PC box) and checks what comes out. The save is never
in this repo; by default it looks for one beside the project, and skips if there's none.

## Files

| Path | What |
|---|---|
| `index.html` | About |
| `docs.html`, `assets/docs.js` | Documentation, a floor at a time |
| `calc.html`, `assets/calc.js`, `assets/calc-engine.js` | Damage calculator (the engine is pure and runs in Node): your party and boxes from a dropped save (with optional matchup colours), the opponents by floor and area, Showdown import / export, colour themes |
| `assets/save.js` | Reads a save in the browser (never uploaded) |
| `assets/icons.png` | Party icons, from the game's own graphics (generated) |
| `patcher.html` | Patcher (coming soon) |
| `assets/site.js` | Header, footer, data loading, the floors' codes. The game's title is set here once |
| `assets/style.css` | Styles |

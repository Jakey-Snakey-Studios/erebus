# Erebus Design Notes

## Pitch (Jacob, Dec 20, 2026)
An original light-gun-style rail shooter with the feel of classic Doom. The camera follows a set path and stops for ambushes; demons burst out of doorways; you aim with a mouse or light gun and reload by shooting off-screen. Weapons are picked up along the way (shotgun, chaingun, plasma; the rocket launcher was cut on 20 Dec at Jacob's call). Some paths branch, and each stage ends with a boss that has weak points.

Kickoff answers: PC browser first; mouse plus light gun (Sinden and GUN4IR act as a mouse); a bigger campaign; title "Erebus" (Jacob's pick).
Jacob's ruling: use Freedoom's code and assets (BSD). Freedoom ships data only (maps, art, sounds), no engine, so the game engine is our own (three.js), and it reads Freedoom's data.

## How It Works
- `tools/wad_extract.py` pulls maps, composite textures, flats, sprites, the status bar and sounds out of `freedoom1.wad`; `tools/pack.py` packs sprites into one atlas per family and converts sounds to ogg.
- `src/level.js` builds the map in 3D: walls with the original texture pegging, floors and ceilings from sector outlines, doors and lifts as moving slabs, a sky cylinder. One shader gives the original look: palette texels, sector light, distance darkening in 32 steps, and up to six moving lights (muzzle flashes, fireballs, blasts). The world is stretched 1.2 on height, as the original's tall pixels were.
- `src/sprites.js` draws sprites as billboards with the 8 view angles, and tests hits against the sprite's real pixels.
- `src/stage1.js` is the rail script. Routes were checked with a pathfinder against the map's walls, steps and headroom. Spawn spots for each stop are found at load: open floor the stop's camera can see.

## Genre Rules Applied
- Fair attacks: a closing ring warns before any attack, at most two enemies wind up at once, and enemies only attack while on screen. Shooting one mid-windup interrupts it (pain chance from Freedoom's monster data).
- Projectiles (imp and boss fireballs) can be shot down.
- Monsters move only between spots in view; anyone hidden for 3.5 s teleports back into view.
- Unlimited continues halve the score; rank from score, accuracy, damage taken and continues.

## Jakey And The Cutscenes (Jacob, Dec 20, 2026; removed the same day)
Removed in 0.2.0 at Jacob's call ("remove jakey from this"): the model files are gone and `src/jakey.js` is not loaded; the cutscene code stays dormant (it only runs when `JK.ready`). The notes below describe what was built.

Jacob: "lets make Jakey's 3d avatar in this. start sections with a camera pan around his character into his vision. make small animated cut scenes with him".
- Model: `assets/jakey/jakey.glb`, exported from the studio's `jacob_v10.glb` with the character pipeline's `driver_export.py` (full mesh, Draco, 8 clips: Pistol Idle, Kneeling Idle, Kneel To Stand, Walk, Run; Rifle Jump Down, Idle, Idle Aiming). The pistol rides `Socket_HandR`; the re-export leaves socket offsets 100x too far, so `src/jakey.js` scales them back (checked: pistol 7 cm from the wrist).
- He is scaled so his eyes sit at the gameplay eye height (46 map units), so the push into his eyes lands on the real play camera.
- Every cutscene ends on the exact gameplay camera position and rotation; a QA sampler checks for jumps above 40 units or 0.12 in rotation between 100 ms samples (the only one flagged is the deliberate cut between the two boss shots).

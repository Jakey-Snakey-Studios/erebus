# Erebus Changelog

## 0.6.0 (Dec 23, 2026): New Menus And HUD (Live)
Design pass on every screen. Went live on Dec 23, 2026. Every file now carries its version, so a returning player never mixes old code with a new page.
- **Stage select.** Three blast doors: open with a picture of the stage if you can play it, shut until you clear the one before. It replaces a Play button that did the same thing as Stage 1.
- **HUD.** The score is top centre, the guns you carry are pictures, and the health and ammo digits are bright enough to read.
- **No red over the screen** when you are hit. The health plate flares instead.
- Restart Stage on the pause screen.
- How To Play, Settings, What's New and Credits each have their own screen, over the title and over the pause screen.
- Arrow keys, Enter and Esc work in every menu (`jss-menu.js`).
- A Pause button on phones and iPads, where there was no way to pause.

## 0.5.1 (Dec 21, 2026): Pointer Rule
- Pointer stays visible on menus; hides only in play once a controller or light gun is used (Jacob, 21 Dec). The stage still hides the pointer under the game's own crosshair while you aim with the mouse.

## 0.5.0 (Dec 21, 2026): Two New Stages
- Stage 2, Deep Vault (Freedoom E1M4): the longest ride yet, gate to loading yard to great hall, cells and descent, ending on the lip of a flooded pit against a new boss, The Crawler (Freedoom's spider tank: shoot its two pods, then the turret, then turret and core).
- Stage 3, Sludge Works (Freedoom E1M3): intake hall, pump room, sludge vats, a catwalk and the control room, ending with The Annihilator (claws, then twin barrels, then the face), who fires rockets you can shoot out of the air.
- New monster: a floating demon that soaks up shots and spits blue fireballs.
- Next Stage button after the tally: your score, guns, ammo and health carry over (health topped up to 60).
- Stage select on the title screen: clearing a stage unlocks the next one.
- New stage music for Stages 2 and 3 (Pixabay, licensed).
- Behind the scenes: `tools/autorail.py` drafts a rail through any Freedoom map using walking rules (no walls, railings, windows or ledge vaults), so new stages are clip-free from the start.

## 0.4.2 (Dec 21, 2026): Review 4 Notes
- Doorways no longer show a strip of the outside: a door's side walls now reach its open height (they stopped at the closed height, leaving a hole beside an open door). This applies to every door in the level.
- The plasma rifle no longer jitters: it stays on its firing frame and only the muzzle flash alternates.

## 0.4.1 (Dec 21, 2026): Review 3 Notes
- Into Nukage Processing: the camera clears the doorway before it turns and stops further into the room, away from the door jamb and the light column that filled the screen.
- The worm demons are easier: 90 health (was 150), a slower rush, a longer windup you can shoot through, and a softer bite.
- Boss supplies (chaingun and medkit) are placed where the camera can see and shoot them; the medkit was hidden behind the rock slab.

## 0.4.0 (Dec 21, 2026): Review 2 Notes
- One route for now: the north rooms of E1M1 can only be reached by vaulting a window ledge, so the branch and the "lock" are gone. Branching returns in Stage 2 at a real door in view.
- No more window jumps: the reactor bay fades to black and the ride picks up in the crater on the way to the arena.
- Monsters walk in from cover or from the edge of the screen instead of teleporting into the open; teleporting in is only the fallback.
- The pistol is now a Heavy Magnum: six rounds that drop zombies in one, stagger and shove, with a heavier recorded .44 shot.
- More kick on every gun: the view punches up and settles, the gun jumps, and the shake is sized per gun.
- The Warden is easier: less health (300, 300, 420), weaker and slower fireballs, fewer in a volley, fewer lost souls. His weak-point rings stay pinned to his body, and the hit tint is light and short (he no longer stays pink).

## 0.3.0 (Dec 21, 2026): Review 1 Notes
- New shotgun: the Double Shotgun (Freedoom 2's double-barrel) replaces the pump gun. Ten pellets in a wide flat blast that staggers and shoves enemies back, with a break-open, load and close cycle after every shot.
- New HUD: two tight plates. Left: face, health and a health bar. Right: the magazine as bullets (a segmented bar for the big guns) that refill as you reload, with reserve ammo and the gun's name.
- Camera clipping: the rail out of the hangar no longer cuts across the window ledge into the courtyard; the vault into Column Hall crosses the ledge square through its middle; the drop to the arena goes through the middle of the window, not its corner, and the camera holds its height over a rail or ledge until it is past it. The camera keeps off solid walls only, so it no longer sticks and jumps at ledges.

## 0.2.0 (Dec 20, 2026): Playtest Fixes
- Sound effects play again (they were never loaded; only the music played).
- Snappier guns: a click a moment early is kept and fires the instant the gun is ready; weapon timers ignore hit-stop; faster pistol (0.13 s) and shotgun (0.52 s); quicker swaps and reloads; a white hit marker on the crosshair.
- Reload is automatic when the magazine runs dry (shooting off-screen or right-click still reloads early).
- The rocket launcher is gone: plasma rifle and shotgun pickups take its two spots; keys 1 to 4 pick guns.
- Jakey is taken out of Erebus: the stage opens on its title card, the boss teleports straight in, and the clear screen leads to the tally.
- Clipping: enemies by a wall are no longer sliced by it; the camera keeps off walls on the rail and stops in the middle of the freight lift.
- Spawns: no enemies down in pits or on lowered lifts; enemies bursting out of a doorway wait until the door is up.
- No more screen-filling blasts: a fireball hitting you or a barrel going up beside you keeps its flash, shake and sound but not the sprite.
- Stage Clear now leads to the tally (it looped without the ending cutscene).

## 0.1.0 (Dec 20, 2026): First Stage
- Stage 1: Outpost Breach, an on-rails ride through Freedoom's E1M1, converted to 3D at load (walls, floors, doors that open as you arrive, a freight lift, sky).
- Seven ambush stops with waves of Freedoom's zombies, shotgunners, imps, demons and lost souls; some burst out of doorways.
- A branch at The Junction: shoot the lock for the North Route (Column Hall, The Wound), or stay on the South Route (Nukage Processing, Freight Lift, Reactor Bay).
- Boss: The Warden, with shoulder pods, then skull and core, as weak points.
- Weapons: pistol, shotgun, chaingun, rocket launcher (cut in 0.2.0), plasma rifle; shoot a weapon or medkit to grab it.
- Lightgun play: mouse or light gun aims, shoot off-screen (or right-click) to reload; attack warnings as closing rings; shooting an enemy mid-windup interrupts it; fireballs can be shot down.
- Score, combo, headshots, rank tally, continues; Showcase attract mode.
- Jakey, the player: the stage opens on him kneeling in the start room; the camera circles him as he stands and racks his pistol, then pushes into his eyes and play begins from exactly that view.
- Cutscenes with Jakey: before the boss (a shot of him, then over his shoulder as The Warden teleports in) and the ending (the camera pulls out of his eyes and circles him as he walks to the wreck). Click to skip.

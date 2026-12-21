// Stage 3 rail script on Freedoom's E1M3. Drafted with tools/autorail.py (walkable route, open stops),
// then tuned by hand. `cut` legs fade to black over a lift or ledge the camera can't ride smoothly.
// Working names: stage, captions and boss names are Jacob's call.
export const STAGE3 = {
  map: 'E1M3', title: 'Stage 3', name: 'Sludge Works', music: 'stage3',
  start: [-788, -216], startLook: [-788, 84],
  legs: [
    { pts: [[-792, 8], [-984, 56], [-1000, 56]], stop: {
        id: 'intake', wave: ['SPOS','TROO','HEAD','POSS','TROO','SPOS','SARG','HEAD'], look: [-630, 209], region: [-936, -56, 24, 664], max: 8,
        caption: 'Intake Hall', pickups: [{ kind: 'shotgun' }, { kind: 'stim' }] } },
    { pts: [[-1480, 168], [-1528, 312]], stop: {
        id: 'pumps', wave: ['SPOS','TROO','HEAD','POSS','TROO','SPOS'], look: [-1375, -58], region: [-1624, -296, -1112, 168], max: 6,
        caption: 'Pump Room', pickups: [{ kind: 'chaingun' }] } },
    { pts: [[-1528, 424], [-1560, 456], [-1624, 456], [-1656, 424], [-1672, 392], [-1672, 328], [-1784, 296], [-1864, 328], [-1896, 408], [-1896, 520]], stop: {
        id: 'vats', wave: ['TROO','SARG','SPOS','HEAD','TROO','POSS','SARG','SPOS','TROO'], look: [-2049, 890], region: [-2216, 584, -1832, 1208], max: 9,
        caption: 'Sludge Vats', pickups: [{ kind: 'medi' }, { kind: 'plasma' }] } },
    { cut: [-1784, 1224], pts: [[-1784, 1320], [-1864, 1368], [-2040, 1368]], stop: {
        id: 'catwalk', wave: ['SKUL','HEAD','SKUL','SPOS','TROO'], look: [-1670, 1215], region: [-1864, 1256, -1704, 1480], max: 5,
        caption: 'Upper Catwalk' } },
    { pts: [[-2152, 1304], [-2248, 1304], [-2344, 1368], [-2328, 1528], [-2216, 1576]], stop: {
        id: 'control', wave: ['HEAD','SPOS','TROO','SARG','POSS','HEAD','SPOS','TROO','SARG'], look: [-1846, 1729], region: [-2104, 1448, -1720, 1848], max: 9,
        caption: 'Control Room', pickups: [{ kind: 'medi' }] } },
    { cut: [-1704, 1624], pts: [[-1656, 1880], [-1690, 1990]], stop: { id: 'arena', boss: true } }, // through the door, into the room: not parked in the doorway,
  ],
  routes: {},
  boss: {
    // the annihilator hovers at the far end of the narrow vault (its 120-unit ceiling sets the boss size)
    type: 'CYBR', at: [-1700, 2290], caption: 'Boss: The Annihilator', hp: [420, 420, 560],
    lines: ['The Annihilator Is Enraged', 'Finish It!'], adds: 'SKUL', // lost souls charge in; floaters parked behind him and soaked up shots
    spots: [[-1700, 2290], [-1760, 2200], [-1640, 2220]],
    supplies: [['chaingun', [[-1760, 2160], [-1640, 2160], [-1700, 2180]]], ['medi', [[-1630, 2200], [-1770, 2200], [-1700, 2140]]]], // well ahead of the camera, not in its face
  },
};

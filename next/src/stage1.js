// Stage 1 rail script on Freedoom's E1M1 (map coordinates are Doom units, x east, y north).
// Each leg runs the camera through its points to a stop. A stop's wave spawns on open floor in
// `region` that the stop's camera can see (found at load), and out of any doors in view.
// Pickups go on spare spots of the same set, so they are always in sight.
export const STAGE1 = {
  map: 'E1M1', title: 'Stage 1', name: 'Outpost Breach', music: 'stage1',
  start: [-432, 264], startLook: [0, 264],
  legs: [
    { pts: [[-144, 264]], stop: {
        id: 'hangar', wave: ['POSS','POSS','SPOS','POSS','TROO','POSS','SPOS','TROO'], look: [330, 300], region: [-250, 0, 700, 520], max: 8, speed: 150,
        caption: 'Hangar Ambush',
        pickups: [{ kind: 'shotgun', at: [140, 430] }, { kind: 'stim', at: [-60, 90] }] } },
    { pts: [[110, 160], [360, 104], [648, 96], [912, 48]], stop: { // south of the window ledge: the old line crossed it
        id: 'junction', wave: ['POSS','SPOS','TROO','POSS','SPOS','SARG','TROO'], look: [900, 360], region: [600, -100, 1010, 520], max: 7,
        caption: 'The Junction',
        pickups: [{ kind: 'chaingun', at: [740, 300] }] } },
      { pts: [[930, -40], [958, -150], [962, -235], [952, -318]], stop: { // well clear of the doorway before it turns, or the jamb fills the screen
          id: 'southhall', wave: ['POSS','TROO','SPOS','POSS','TROO','SARG','SPOS','TROO','POSS','SARG'], look: [700, -560], region: [480, -1060, 1250, -200], max: 10,
          caption: 'Nukage Processing',
          pickups: [{ kind: 'plasma', at: [760, -420] }, { kind: 'medi', at: [1150, -300] }] } },
      { pts: [[1330, -444]], stop: { // ride in to the middle of the lift: on its edge the shaft walls cut through the camera
          id: 'lift', wave: ['TROO','SKUL','TROO','SPOS','SKUL','TROO'], look: [1600, -320], region: [1300, -700, 2050, -150], max: 6, lift: true,
          caption: 'Freight Lift' } },
      { pts: [[2184, -288], [2280, -192]], stop: {
          id: 'eastroom', wave: ['SPOS','POSS','TROO','SPOS','SARG','TROO','POSS','SPOS','SARG','TROO'], look: [2380, -420], region: [2150, -720, 2560, 60], max: 10,
          caption: 'Reactor Bay', pickups: [{ kind: 'medi', at: [2420, -150] }] } },
      // no walkable way down to the arena in E1M1 (every route clips a window or a railing): cut to black, open in the crater
      { cut: [1760, 900], pts: [[1600, 905], [1450, 900]], stop: { id: 'arena', boss: true } },
  ],
  // one route for now (Jacob, 21 Dec): the north rooms are only reachable by vaulting a window ledge in E1M1.
  // Branching comes back in Stage 2 at a real door in view.
  routes: {},
  boss: {
    at: [1500, 1280], caption: 'Boss: The Warden', hp: [300, 300, 420],
    // the camera drops into the cavern basin; later phases stride to new spots in it
    spots: [[1500, 1280], [1380, 1150], [1650, 1320]],
  },
};

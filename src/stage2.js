// Stage 2 rail script on Freedoom's E1M4. Drafted with tools/autorail.py, then tuned by hand.
// Names approved by Jacob 21 Dec 2026; changes to them are his call.
export const STAGE2 = {
  map: 'E1M4', title: 'Stage 2', name: 'Deep Vault', music: 'stage2',
  start: [896, -1760], startLook: [896, -1460],
  legs: [
    { pts: [[904, -1368]], stop: {
        id: 'gate', wave: ['POSS','SPOS','POSS','TROO','SPOS','SARG','TROO'], look: [534, -1215], region: [-24, -1672, 840, -808], max: 7,
        caption: 'Vault Gate', pickups: [{ kind: 'shotgun' }, { kind: 'stim' }] } },
    { pts: [[1368, -888]], stop: {
        id: 'yard', wave: ['HEAD','SPOS','TROO','SARG','POSS','HEAD','SPOS','TROO'], look: [1085, -1171], region: [424, -2008, 1400, -856], max: 8,
        caption: 'Loading Yard', pickups: [{ kind: 'chaingun' }] } },
    { pts: [[1576, -872], [1832, -696], [1944, -680], [1976, -584], [1912, -520], [1288, -536], [1080, -328]], stop: {
        id: 'hall', wave: ['TROO','SARG','HEAD','SPOS','SKUL','TROO','SARG','SPOS','HEAD','TROO'], look: [680, -328], region: [-24, -664, 952, 216], max: 10,
        caption: 'Great Hall', pickups: [{ kind: 'plasma' }, { kind: 'medi' }] } },
    { pts: [[680, -120], [552, 8]], stop: {
        id: 'cells', wave: ['SKUL','HEAD','SPOS','SKUL','TROO','SARG','SPOS'], look: [705, -362], region: [328, -696, 1400, -56], max: 7,
        caption: 'Holding Cells' } },
    { pts: [[392, 120], [328, 312], [328, 584]], stop: {
        id: 'descent', wave: ['HEAD','SARG','SPOS','TROO','HEAD','SARG','SPOS','TROO','SKUL','HEAD'], look: [328, 984], region: [-168, 728, 824, 1704], max: 10,
        caption: 'The Descent', pickups: [{ kind: 'medi' }] } },
    { pts: [[170, 1100], [258, 1055]], stop: { id: 'arena', boss: true } }, // up on the walkway's lip over the pit: from behind it, the lip hides the boss,
  ],
  routes: {},
  boss: {
    // the spider tank stalks the flooded pit below the walkway
    type: 'SPID', at: [600, 1150], caption: 'Boss: The Crawler', hp: [360, 360, 480],
    lines: ['The Crawler Is Exposed', 'Finish It!'], adds: 'SKUL',
    spots: [[600, 1160], [540, 1250], [660, 1170]], // mid-pit: it is wide
    supplies: [['chaingun', [[200, 1000], [250, 940], [100, 1120]]], ['medi', [[150, 1180], [60, 1180], [250, 1000]]]],
  },
};

// Trainer persistence (trainerData.json): default settings, additive
// sanitising, per-mode rep validation, F2L case aggregates, hydration guard,
// legacy localStorage migration and isolation from the timer/library stores.
// Run: node test/trainerData.test.mjs
import assert from 'node:assert/strict';
import {
  TRAINER_STORE_VERSION, MAX_TRAINER_REPS, MAX_TRAINER_SCRAMBLE_LENGTH, F2L_CASE_IDS, F2L_SLOT_KEYS,
  DEFAULT_TRAINER_SETTINGS, defaultTrainerSettings, emptyTrainerStore,
  sanitizeTrainerSettings, computeF2LCaseStats, computeF2LSlotStats, sanitizeTrainerStore,
} from '../src/core/trainerData.js';

let checks = 0;
function ok(cond, label) {
  if (!cond) throw new Error(`FAILED: ${label}`);
  checks++;
}
function eq(actual, expected, label) {
  assert.deepStrictEqual(actual, expected, label);
  checks++;
}
function makeLocalStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}
function setGlobal(name, value) {
  Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
}
const savedDescriptors = {
  window: Object.getOwnPropertyDescriptor(globalThis, 'window'),
  localStorage: Object.getOwnPropertyDescriptor(globalThis, 'localStorage'),
};
function restoreGlobals() {
  for (const [name, desc] of Object.entries(savedDescriptors)) {
    if (desc) Object.defineProperty(globalThis, name, desc);
    else delete globalThis[name];
  }
}
let caseId = 0;
function fresh(label) {
  caseId++;
  return import(`../src/core/trainerData.js?case=${encodeURIComponent(label)}-${caseId}-${Date.now()}-${Math.random()}`);
}

// ------------------------------------------------------------ defaults
{
  eq(TRAINER_STORE_VERSION, 1, 'store schema version');
  eq(F2L_CASE_IDS.length, 41, '41 stable F2L case IDs');
  eq(F2L_CASE_IDS[0], 'F2L 1', 'first F2L ID');
  eq(F2L_CASE_IDS[40], 'F2L 41', 'last F2L ID');
  const d = defaultTrainerSettings();
  eq(d.activeMode, 'cross', 'default mode is Cross');
  eq(d.cross.color, 'white', 'default cross color white');
  eq(d.cross.depthMode, 'any', 'default cross depth filter any');
  eq(d.cross.crossOnly, true, 'default Cross-only ON');
  eq(DEFAULT_TRAINER_SETTINGS.cross.crossOnly, true, 'default constant enables Cross-only');
  eq(d.crossPlus1.targetPair, 'auto', 'default Cross+1 target Auto');
  ok(!('crossOnly' in d.crossPlus1), 'Cross+1 has no Cross-only setting');
  ok(!('crossOnly' in d.f2l), 'F2L has no Cross-only setting');
  eq(d.f2l.slot, 'FR', 'default F2L slot FR');
  eq(d.f2l.preAuf, 'none', 'default F2L pre-AUF none');
  eq(d.f2l.rotateY, 'none', 'default F2L rotate none');
  eq(d.f2l.crossColor, 'white', 'default F2L cross white');
  eq(d.f2l.hideCaseName, true, 'default hide case name ON');
  eq(d.f2l.maskPieces, false, 'default masking off');
  eq(d.f2l.displayMode, 'both', 'default display mode both');
  eq(d.f2l.eo, 'all', 'default F2L EO filter all');
  eq(d.f2l.showEoHint, false, 'default Show EO hint OFF');
  eq(DEFAULT_TRAINER_SETTINGS.f2l.showEoHint, false, 'default constant keeps Show EO hint OFF');
  eq(d.f2l.drillOrder, 'random', 'default drill order random');
  eq(d.f2l.selectedCaseIds, F2L_CASE_IDS, 'all 41 cases selected by default');
  eq(DEFAULT_TRAINER_SETTINGS.f2l.selectedCaseIds.length, 41, 'default constant keeps 41 IDs');

  // Fresh copies: mutating one must never leak into the next.
  d.f2l.selectedCaseIds.pop();
  d.cross.blind = true;
  eq(defaultTrainerSettings().f2l.selectedCaseIds.length, 41, 'returned settings arrays are copies');
  eq(defaultTrainerSettings().cross.blind, false, 'returned settings objects are copies');

  const store = emptyTrainerStore();
  eq(store.version, 1, 'empty store version');
  eq(store.settings, defaultTrainerSettings(), 'empty store starts with default settings');
  eq(store.modes.cross, { reps: [] }, 'empty cross mode');
  eq(store.modes.crossPlus1, { reps: [] }, 'empty crossPlus1 mode');
  eq(store.modes.f2l, { reps: [], caseStats: {}, slotStats: {} }, 'empty f2l mode');
  ok(emptyTrainerStore().modes !== store.modes, 'emptyTrainerStore returns fresh objects');
}

// ------------------------------------------------------------ settings sanitising
{
  eq(sanitizeTrainerSettings(null), defaultTrainerSettings(), 'null settings fall back');
  eq(sanitizeTrainerSettings([]), defaultTrainerSettings(), 'array settings fall back');
  eq(sanitizeTrainerSettings('junk'), defaultTrainerSettings(), 'string settings fall back');

  const rich = {
    activeMode: 'f2l',
    cross: { depthMode: 'exact', exactDepth: 7, color: 'dual', blind: true, showCube: false, crossOnly: false },
    crossPlus1: {
      depthMode: 'hard', exactDepth: 2, color: 'yellow', blind: true, showCube: false,
      targetPair: 'BR', highlightPair: true,
    },
    f2l: {
      filter: 'weakest', group: 'Trapped Corner', eo: 'good', showEoHint: true, selectedCaseIds: ['F2L 3', 'F2L 1', 'F2L 3', 'bogus', 7, 'F2L 42'],
      drillOrder: 'recap', displayMode: '3d', slot: 'random', preAuf: 'random', rotateY: 'y2',
      crossColor: 'yellow', hideCaseName: false, maskPieces: true,
    },
    sections: { reveal: false, history: true, breakdown: true },
    future: 'ignored',
  };
  const clean = sanitizeTrainerSettings(rich);
  eq(clean, {
    activeMode: 'f2l',
    cross: { depthMode: 'exact', exactDepth: 7, color: 'dual', blind: true, showCube: false, crossOnly: false },
    crossPlus1: {
      depthMode: 'hard', exactDepth: 2, color: 'yellow', blind: true, showCube: false,
      targetPair: 'BR', highlightPair: true,
    },
    f2l: {
      filter: 'weakest', group: 'Trapped Corner', eo: 'good', showEoHint: true, selectedCaseIds: ['F2L 3', 'F2L 1'],
      drillOrder: 'recap', displayMode: '3d', slot: 'random', preAuf: 'random', rotateY: 'y2',
      crossColor: 'yellow', hideCaseName: false, maskPieces: true,
    },
    sections: { reveal: false, history: true, breakdown: true },
  }, 'valid settings round-trip, unknown keys and invalid IDs dropped');

  const bad = sanitizeTrainerSettings({
    activeMode: 'nope',
    cross: { depthMode: 'impossible', exactDepth: 99, color: 'purple', blind: 'yes', showCube: 0 },
    crossPlus1: { targetPair: 'XX', exactDepth: -4, color: 'red', highlightPair: 1 },
    f2l: {
      filter: 'everything', group: 'Nope', eo: 'maybe', selectedCaseIds: 'all', drillOrder: 'sequential',
      displayMode: 'video', slot: 'FRONT', preAuf: 'x', rotateY: 'x2', crossColor: 'dual',
      hideCaseName: undefined, maskPieces: 0,
    },
    sections: { reveal: 'yes' },
  });
  eq(bad.activeMode, 'cross', 'invalid active mode falls back');
  eq(bad.cross.depthMode, 'any', 'invalid depth mode falls back');
  eq(bad.cross.exactDepth, 8, 'exactDepth clamps high');
  eq(bad.cross.color, 'white', 'invalid color falls back');
  eq(bad.cross.blind, true, 'boolean coercion for blind');
  eq(bad.cross.showCube, false, 'boolean coercion for showCube');
  eq(bad.cross.crossOnly, true, 'missing crossOnly keeps default ON for older files');
  eq(sanitizeTrainerSettings({ cross: { crossOnly: false } }).cross.crossOnly, false, 'persisted Cross-only off survives');
  eq(sanitizeTrainerSettings({ cross: { crossOnly: 0 } }).cross.crossOnly, false, 'falsy crossOnly coerced off');
  eq(bad.crossPlus1.targetPair, 'auto', 'invalid target pair falls back');
  eq(bad.crossPlus1.exactDepth, 1, 'exactDepth clamps low');
  eq(bad.crossPlus1.color, 'white', 'invalid Cross+1 color falls back');
  eq(bad.crossPlus1.highlightPair, true, 'boolean coercion for highlightPair');
  eq(bad.f2l.filter, 'all', 'invalid filter falls back');
  eq(bad.f2l.group, 'all', 'invalid group falls back');
  eq(bad.f2l.eo, 'all', 'invalid EO filter falls back');
  eq(bad.f2l.showEoHint, false, 'missing Show EO hint defaults OFF for older saves');
  eq(sanitizeTrainerSettings({ f2l: { showEoHint: true } }).f2l.showEoHint, true, 'persisted Show EO hint survives');
  eq(sanitizeTrainerSettings({ f2l: { showEoHint: 0 } }).f2l.showEoHint, false, 'falsy Show EO hint coerced OFF');
  eq(bad.f2l.selectedCaseIds.length, 41, 'non-array selection falls back to all cases');
  eq(bad.f2l.drillOrder, 'random', 'invalid drill order falls back');
  eq(bad.f2l.displayMode, 'both', 'invalid display mode falls back');
  eq(bad.f2l.slot, 'FR', 'invalid slot falls back');
  eq(bad.f2l.preAuf, 'none', 'invalid pre-AUF falls back');
  eq(bad.f2l.rotateY, 'none', 'invalid rotation falls back');
  eq(bad.f2l.crossColor, 'white', 'invalid F2L cross color falls back');
  eq(bad.f2l.hideCaseName, true, 'undefined hideCaseName keeps default ON');
  eq(bad.f2l.maskPieces, false, 'falsy maskPieces kept');
  eq(bad.sections.reveal, true, 'string truthy section flag');

  const emptySelection = sanitizeTrainerSettings({ f2l: { selectedCaseIds: [] } });
  eq(emptySelection.f2l.selectedCaseIds, [], 'explicit empty case selection survives (0 active cases)');
  eq(sanitizeTrainerSettings({ f2l: { eo: 'bad' } }).f2l.eo, 'bad', 'valid EO filter survives');
  eq(sanitizeTrainerSettings({ f2l: { eo: 'good' } }).f2l.eo, 'good', 'good EO filter survives');
  eq(sanitizeTrainerSettings({ f2l: { drillOrder: 'mirrorPairs' } }).f2l.drillOrder, 'mirrorPairs', 'Mirror pairs order survives');
  eq(sanitizeTrainerSettings({ f2l: { drillOrder: 'weakestSlot' } }).f2l.drillOrder, 'weakestSlot', 'Weakest slot order survives');
  for (const slot of ['FR', 'FL', 'BR', 'BL', 'front', 'back', 'all', 'random']) {
    eq(sanitizeTrainerSettings({ f2l: { slot } }).f2l.slot, slot, `slot preset ${slot} survives`);
  }
  eq(sanitizeTrainerSettings({ f2l: { slot: 'front' } }).f2l.slot, 'front', 'Front preset survives');
  eq(sanitizeTrainerSettings({ cross: { exactDepth: 'NaN' } }).cross.exactDepth, 5, 'non-numeric exactDepth falls back');
}

// ------------------------------------------------------------ store sanitising
{
  eq(sanitizeTrainerStore(null), emptyTrainerStore(), 'null store becomes empty');
  eq(sanitizeTrainerStore('x'), emptyTrainerStore(), 'string store becomes empty');

  const raw = {
    version: 99,
    settings: { activeMode: 'crossPlus1', cross: { color: 'yellow' } },
    unknownTop: { keep: false },
    modes: {
      cross: {
        reps: [
          {
            id: 'c1', timestamp: 1000, timeMs: 4321.6, penalty: '+2', scramble: 'R U', crossColor: 'yellow',
            optimalDepth: 5, blind: true, blindRating: 'paused', crossMoves: "R U R'", future: 1,
          },
          { timestamp: 2000, timeMs: 3000, penalty: 'weird', scramble: 'x'.repeat(500), optimalDepth: 99, blindRating: 'nope' },
          { id: 'c1', timestamp: 3000, timeMs: 1000 }, // duplicate ID
          { id: 'bad-time', timeMs: -5 },
          { id: 'bad-time2', timeMs: 'abc' },
          'not an object',
          null,
        ],
      },
      crossPlus1: {
        reps: [
          {
            id: 'p1', timestamp: 4000, timeMs: 6000, penalty: 'none', scramble: 'F', crossColor: 'white',
            optimalDepth: 4, blind: false, blindRating: '', targetPair: 'FR', pairName: 'Green–Red',
            pairLanding: 'Paired in the FR slot', crossMoves: 'R U', insertMoves: "R U R' U'",
          },
          { id: 'p2', timestamp: 5000, timeMs: 1500, penalty: 'DNF', optimalDepth: 99, targetPair: '' },
        ],
      },
      f2l: {
        reps: [
          {
            id: 'f1', timestamp: 1000, timeMs: 2000, penalty: '+2', scramble: 'R U', caseId: 'F2L 2',
            caseName: 'F2L 2', slot: 'BR', preAuf: 'U', rotateY: 'y', crossColor: 'white', alg: "R U R'", displayMode: '3d',
          },
          {
            id: 'f2', timestamp: 5000, timeMs: 1000, penalty: 'none', scramble: 'F', caseId: 'F2L 2',
            caseName: 'F2L 2', slot: 'FR', preAuf: 'none', rotateY: "y'", crossColor: 'yellow', alg: "R U R'", displayMode: 'scramble',
          },
          { id: 'f3', timestamp: 6000, timeMs: 900, penalty: 'DNF', caseId: 'F2L 2', caseName: 'F2L 2', slot: 'FR', preAuf: 'none', rotateY: 'none', crossColor: 'white', alg: '', displayMode: 'both' },
          { id: 'f-bad-id', timestamp: 7000, timeMs: 900, caseId: 'F2L 42', caseName: 'Nope' },
          { id: 'f-bad-id2', timestamp: 7000, timeMs: 900, caseId: 'F2L 0', caseName: 'Nope' },
          { id: 'f-bad-slot', timestamp: 8000, timeMs: 1100, caseId: 'F2L 3', slot: 'nope', preAuf: 'random', rotateY: 'random' },
        ],
        caseStats: { 'F2L 99': { attempts: 5000, avg: 1 } },
      },
    },
  };
  const clean = sanitizeTrainerStore(raw);
  eq(clean.version, TRAINER_STORE_VERSION, 'store version pinned to schema version');
  ok(!('unknownTop' in clean), 'unknown top-level fields dropped');
  eq(clean.settings.activeMode, 'crossPlus1', 'valid active mode kept');
  eq(clean.settings.cross.color, 'yellow', 'partial cross settings merged additively');
  eq(clean.settings.cross.depthMode, 'any', 'missing cross setting filled with default');
  eq(clean.settings.cross.crossOnly, true, 'missing crossOnly filled with default ON');
  eq(clean.settings.f2l.selectedCaseIds.length, 41, 'missing F2L selection filled with all cases');

  const crossReps = clean.modes.cross.reps;
  eq(crossReps.length, 2, 'invalid and duplicate cross reps dropped');
  eq(crossReps[0], {
    id: 'c1', timestamp: 1000, timeMs: 4322, penalty: '+2', scramble: 'R U', crossColor: 'yellow',
    optimalDepth: 5, blind: true, blindRating: 'paused', crossMoves: "R U R'",
  }, 'valid cross rep keeps fields, rounds time, drops unknown fields');
  eq(crossReps[1].id, 'rep-2000-3000', 'missing rep ID generated');
  eq(crossReps[1].penalty, 'none', 'invalid penalty falls back to none');
  eq(crossReps[1].scramble.length, MAX_TRAINER_SCRAMBLE_LENGTH, 'scramble capped at max length');
  eq(crossReps[1].optimalDepth, 20, 'optimal depth clamped to 20');
  eq(crossReps[1].blindRating, '', 'invalid blind rating cleared');
  eq(crossReps[1].blind, false, 'blind flag defaults to false');

  const plusReps = clean.modes.crossPlus1.reps;
  eq(plusReps.length, 2, 'Cross+1 reps kept');
  eq(plusReps[0].targetPair, 'FR', 'Cross+1 target pair kept');
  eq(plusReps[0].pairName, 'Green–Red', 'Cross+1 pair name kept');
  eq(plusReps[0].insertMoves, "R U R' U'", 'Cross+1 insert moves kept');
  eq(plusReps[1].targetPair, 'auto', 'empty target pair falls back to auto');
  eq(plusReps[1].penalty, 'DNF', 'DNF penalty kept');
  eq(plusReps[1].optimalDepth, 20, 'cross depth clamped');

  const f2lReps = clean.modes.f2l.reps;
  eq(f2lReps.length, 4, 'invalid F2L case IDs dropped');
  eq(f2lReps.map((r) => r.id), ['f1', 'f2', 'f3', 'f-bad-slot'], 'valid F2L reps keep order');
  eq(f2lReps[0].slot, 'BR', 'F2L slot kept');
  eq(f2lReps[0].preAuf, 'U', 'F2L pre-AUF kept');
  eq(f2lReps[0].rotateY, 'y', 'F2L rotation kept');
  eq(f2lReps[1].crossColor, 'yellow', 'F2L cross color kept');
  eq(f2lReps[3].slot, 'FR', 'invalid F2L slot falls back to FR');
  eq(f2lReps[3].preAuf, 'none', 'random pre-AUF resolves to none in stored reps');
  eq(f2lReps[3].rotateY, 'none', 'random rotation resolves to none in stored reps');
  ok(!('caseStats' in clean.modes.cross) && !('caseStats' in clean.modes.crossPlus1), 'only F2L mode carries case stats');

  eq(clean.modes.f2l.caseStats, {
    'F2L 2': { attempts: 3, best: 1000, avg: 2500, lastTime: 1000, lastPracticed: 5000 },
    'F2L 3': { attempts: 1, best: 1100, avg: 1100, lastTime: 1100, lastPracticed: 8000 },
  }, 'F2L case stats rebuilt from reps (stale persisted stats ignored)');

  eq(clean.modes.f2l.slotStats, {
    'F2L 2': {
      FR: { reps: 2, clean: 1, ok: 1, best: 1000, recentAvg: 1000 },
      BR: { reps: 1, clean: 0, ok: 1, best: 4000, recentAvg: 4000 },
    },
    'F2L 3': {
      FR: { reps: 1, clean: 1, ok: 1, best: 1100, recentAvg: 1100 },
    },
  }, 'per-slot mastery rebuilt additively from reps (invalid slot falls back to FR)');

  // Rep count cap keeps the newest records.
  const many = Array.from({ length: MAX_TRAINER_REPS + 7 }, (_, i) => ({
    id: `r${i}`, timestamp: i + 1, timeMs: 1000 + i, penalty: 'none', scramble: 'R U', optimalDepth: 3,
  }));
  const capped = sanitizeTrainerStore({ modes: { cross: { reps: many } } });
  eq(capped.modes.cross.reps.length, MAX_TRAINER_REPS, 'rep list capped');
  eq(capped.modes.cross.reps[0].id, 'r7', 'oldest reps trimmed first');
  eq(capped.modes.cross.reps[capped.modes.cross.reps.length - 1].id, `r${MAX_TRAINER_REPS + 6}`, 'newest rep retained');
}

// ------------------------------------------------------------ F2L case stats
{
  const reps = [
    { caseId: 'F2L 1', timeMs: 4000, penalty: 'none', timestamp: 100 },
    { caseId: 'F2L 1', timeMs: 3000, penalty: '+2', timestamp: 200 },
    { caseId: 'F2L 1', timeMs: 1000, penalty: 'DNF', timestamp: 300 },
    { caseId: 'F2L 1', timeMs: 2500, penalty: 'none', timestamp: 400 },
    { caseId: 'F2L 10', timeMs: 2000, penalty: 'DNF', timestamp: 500 },
    { caseId: 'F2L 2', timeMs: 1000, penalty: 'none', timestamp: 50 },
    { caseId: 'not-a-case', timeMs: 100, penalty: 'none', timestamp: 1 },
    null,
  ];
  const stats = computeF2LCaseStats(reps);
  eq(Object.keys(stats), ['F2L 1', 'F2L 2', 'F2L 10'], 'case stats sorted numerically and skip invalid IDs');
  eq(stats['F2L 1'], { attempts: 4, best: 2500, avg: 3833, lastTime: 2500, lastPracticed: 400 }, 'DNF ignored in avg/best, +2 counted');
  eq(stats['F2L 2'], { attempts: 1, best: 1000, avg: 1000, lastTime: 1000, lastPracticed: 50 }, 'single solve case');
  eq(stats['F2L 10'], { attempts: 1, best: 0, avg: 0, lastTime: 0, lastPracticed: 0 }, 'DNF-only case has zero time stats');
  eq(computeF2LCaseStats([]), {}, 'empty reps produce no stats');
}

// ------------------------------------------------------------ F2L per-slot stats
{
  eq(F2L_SLOT_KEYS, ['FR', 'FL', 'BR', 'BL'], 'slot mastery keys are the four concrete slots');
  const reps = [
    { caseId: 'F2L 4', slot: 'FL', timeMs: 5000, penalty: 'none', timestamp: 1 },
    { caseId: 'F2L 4', slot: 'FL', timeMs: 1000, penalty: '+2', timestamp: 2 },
    { caseId: 'F2L 4', slot: 'FL', timeMs: 900, penalty: 'DNF', timestamp: 3 },
    { caseId: 'F2L 4', slot: 'FL', timeMs: 2000, penalty: 'none', timestamp: 4 },
    { caseId: 'F2L 4', slot: 'FL', timeMs: 4000, penalty: 'none', timestamp: 5 },
    { caseId: 'F2L 4', slot: 'FL', timeMs: 1000, penalty: 'none', timestamp: 6 },
    { caseId: 'F2L 4', slot: 'FL', timeMs: 3000, penalty: 'none', timestamp: 7 },
    { caseId: 'F2L 4', slot: 'FL', timeMs: 2500, penalty: 'none', timestamp: 8 },
    { caseId: 'F2L 4', slot: 'BL', timeMs: 1200, penalty: 'none', timestamp: 9 },
    { caseId: 'F2L 4', slot: 'nope', timeMs: 1800, penalty: 'none', timestamp: 10 },
    { caseId: 'F2L 3', slot: 'BR', timeMs: 1700, penalty: 'none', timestamp: 11 },
    { caseId: 'F2L 999', slot: 'FR', timeMs: 100, penalty: 'none', timestamp: 12 },
    null,
  ];
  const stats = computeF2LSlotStats(reps);
  eq(Object.keys(stats), ['F2L 3', 'F2L 4'], 'slot stats sorted numerically and skip invalid cases');
  eq(stats['F2L 3'], {
    BR: { reps: 1, clean: 1, ok: 1, best: 1700, recentAvg: 1700 },
  }, 'single BR slot entry');
  eq(stats['F2L 4'], {
    FR: { reps: 1, clean: 1, ok: 1, best: 1800, recentAvg: 1800 },
    FL: { reps: 8, clean: 6, ok: 7, best: 1000, recentAvg: 2500 },
    BL: { reps: 1, clean: 1, ok: 1, best: 1200, recentAvg: 1200 },
  }, 'slot stats count clean/OK reps, best and average of last five OK solves');
  ok(!('FL' in stats['F2L 3']), 'slots without reps are omitted');
  eq(computeF2LSlotStats([]), {}, 'empty reps produce no slot stats');
}

// ------------------------------------------------------------ bridge hydration & saving
try {
  // Existing trainerData.json loads additively and saves through trainer IPC only.
  {
    const legacy = makeLocalStorage({
      'cubesolver.trainer.v1': JSON.stringify({ activeMode: 'f2l' }),
    });
    const saved = [];
    const timerCalls = [];
    const setGlobalBridge = (overrides = {}) => setGlobal('window', {
      cubesolver: {
        loadTrainerData: async () => ({
          ok: true,
          exists: true,
          trainer: {
            version: 1,
            settings: { activeMode: 'f2l', f2l: { slot: 'BL', selectedCaseIds: ['F2L 5', 'F2L 5', 'nope'] }, future: true },
            modes: {
              cross: { reps: [{ id: 'a', timestamp: 10, timeMs: 1234, penalty: 'none', scramble: 'R U', crossColor: 'white', optimalDepth: 4, blind: true, blindRating: 'clean' }] },
              f2l: { reps: [{ id: 'f', timestamp: 20, timeMs: 1500, penalty: 'none', scramble: 'R', caseId: 'F2L 5', slot: 'BL', preAuf: 'none', rotateY: 'none', crossColor: 'white' }] },
            },
            futureField: 'ignored',
          },
        }),
        saveTrainerData: async (payload) => { saved.push(payload); return { ok: true }; },
        saveTimerData: async () => { timerCalls.push('timer'); return { ok: true }; },
        saveLibraryProgress: async () => { timerCalls.push('library'); return { ok: true }; },
        ...overrides,
      },
    });
    setGlobal('localStorage', legacy);
    setGlobalBridge();
    const m = await fresh('trainer-existing');
    eq(m.trainerStoreHydrated(), false, 'starts unhydrated');
    const loaded = await m.loadTrainerStore();
    eq(m.trainerStoreHydrated(), true, 'load hydrates store');
    eq(loaded.settings.activeMode, 'f2l', 'persisted active mode restored');
    eq(loaded.settings.f2l.slot, 'BL', 'persisted F2L slot restored');
    eq(loaded.settings.f2l.selectedCaseIds, ['F2L 5'], 'persisted case selection restored (deduped, invalid dropped)');
    eq(loaded.settings.cross.depthMode, 'any', 'missing settings filled additively');
    eq(loaded.settings.cross.crossOnly, true, 'missing crossOnly filled additively as ON');
    eq(loaded.settings.f2l.showEoHint, false, 'older saves load with Show EO hint OFF');
    eq(loaded.settings.f2l.eo, 'all', 'missing F2L EO filter fills additively');
    eq(loaded.modes.cross.reps.length, 1, 'persisted cross rep loaded');
    eq(loaded.modes.cross.reps[0].blindRating, 'clean', 'blind rating preserved');
    eq(loaded.modes.f2l.reps.length, 1, 'persisted F2L rep loaded');
    eq(loaded.modes.f2l.caseStats['F2L 5'], { attempts: 1, best: 1500, avg: 1500, lastTime: 1500, lastPracticed: 20 }, 'case stats rebuilt on load');
    eq(loaded.modes.f2l.slotStats['F2L 5'], {
      BL: { reps: 1, clean: 1, ok: 1, best: 1500, recentAvg: 1500 },
    }, 'slot stats rebuilt on load');
    ok(!('futureField' in loaded), 'unknown fields dropped on load');
    eq(legacy.map.has('cubesolver.trainer.v1'), false, 'stale legacy trainer key cleared');

    loaded.modes.cross.reps.push({ id: 'b', timestamp: 30, timeMs: 2000, penalty: 'none', scramble: 'F', crossColor: 'white', optimalDepth: 5, blind: false, blindRating: '' });
    const res = await m.saveTrainerStore(loaded);
    eq(res, { ok: true }, 'save resolves ok');
    eq(saved.length, 1, 'save sent through trainer IPC');
    eq(saved[0].version, 1, 'saved schema version');
    eq(saved[0].settings.cross.crossOnly, true, 'saved trainer settings include crossOnly');
    eq(saved[0].settings.f2l.showEoHint, false, 'saved trainer settings include Show EO hint');
    eq(saved[0].settings.f2l.eo, 'all', 'saved trainer settings include F2L EO filter');
    eq(saved[0].modes.f2l.slotStats['F2L 5'].BL.reps, 1, 'saved trainer store includes per-slot mastery');
    eq(saved[0].modes.cross.reps.length, 2, 'saved trainer reps');
    ok(!('futureField' in saved[0]), 'unknown future field not written back');
    eq(timerCalls.length, 0, 'trainer saves never call timer/library IPC');
    eq(await m.flushTrainerStore(), true, 'flushTrainerStore resolves after saves settle');
  }

  // Migration from localStorage on first run (no trainerData.json yet).
  {
    const legacy = makeLocalStorage({
      'cubesolver.trainer.v1': JSON.stringify({ settings: { activeMode: 'crossPlus1', crossPlus1: { targetPair: 'FL' } }, modes: { crossPlus1: { reps: [{ id: 'm1', timestamp: 5, timeMs: 900, penalty: 'none', scramble: 'R', optimalDepth: 3, targetPair: 'FL' }] } } }),
    });
    const saved = [];
    setGlobal('localStorage', legacy);
    setGlobal('window', {
      cubesolver: {
        loadTrainerData: async () => ({ ok: true, exists: false, trainer: null }),
        saveTrainerData: async (p) => { saved.push(p); return { ok: true }; },
      },
    });
    const m = await fresh('trainer-migrate');
    const loaded = await m.loadTrainerStore();
    eq(loaded.settings.activeMode, 'crossPlus1', 'legacy trainer settings migrated');
    eq(loaded.modes.crossPlus1.reps[0].id, 'm1', 'legacy trainer reps migrated');
    eq(saved.length, 1, 'migration persists once through bridge');
    eq(legacy.map.has('cubesolver.trainer.v1'), false, 'legacy key removed after successful migration');
  }

  // Failed migration keeps the legacy key.
  {
    const legacy = makeLocalStorage({
      'cubesolver.trainer.v1': JSON.stringify({ settings: { activeMode: 'f2l' } }),
    });
    setGlobal('localStorage', legacy);
    setGlobal('window', {
      cubesolver: {
        loadTrainerData: async () => ({ ok: true, exists: false, trainer: null }),
        saveTrainerData: async () => ({ ok: false, error: 'disk full' }),
      },
    });
    const origWarn = console.warn;
    console.warn = () => {};
    try {
      const m = await fresh('trainer-migrate-fail');
      const loaded = await m.loadTrainerStore();
      eq(loaded.settings.activeMode, 'f2l', 'migrated data still available in memory');
      eq(legacy.map.has('cubesolver.trainer.v1'), true, 'legacy key kept when migration save fails');
    } finally { console.warn = origWarn; }
  }

  // Load failure keeps the store unhydrated and refuses to overwrite the file.
  {
    const legacy = makeLocalStorage();
    let saveCalls = 0;
    setGlobal('localStorage', legacy);
    setGlobal('window', {
      cubesolver: {
        loadTrainerData: async () => ({ ok: false, error: 'disk error' }),
        saveTrainerData: async () => { saveCalls++; return { ok: true }; },
      },
    });
    const origWarn = console.warn;
    console.warn = () => {};
    try {
      const m = await fresh('trainer-load-fail');
      const loaded = await m.loadTrainerStore();
      eq(loaded, m.emptyTrainerStore(), 'failed load returns empty defaults');
      eq(m.trainerStoreHydrated(), false, 'failed load stays unhydrated');
      const res = await m.saveTrainerStore({ settings: { activeMode: 'f2l' } });
      eq(res.ok, false, 'save refused until hydrated');
      ok(/loaded/i.test(res.error), 'refusal explains hydration guard');
      eq(saveCalls, 0, 'refused save never reaches bridge');
      eq(legacy.map.size, 0, 'refused save never writes localStorage');
    } finally { console.warn = origWarn; }
  }

  // Bridge save rejection reports failure and never forks into localStorage.
  {
    const legacy = makeLocalStorage();
    setGlobal('localStorage', legacy);
    setGlobal('window', {
      cubesolver: {
        loadTrainerData: async () => ({ ok: true, exists: true, trainer: null }),
        saveTrainerData: async () => { throw new Error('ipc down'); },
      },
    });
    const origWarn = console.warn;
    console.warn = () => {};
    try {
      const m = await fresh('trainer-save-fail');
      await m.loadTrainerStore();
      const res = await m.saveTrainerStore({ settings: { activeMode: 'cross' } });
      eq(res.ok, false, 'bridge save rejection returns ok false');
      eq(res.error, 'ipc down', 'bridge error surfaced');
      eq(legacy.map.size, 0, 'failed bridge save does not write localStorage');
    } finally { console.warn = origWarn; }
  }

  // Plain browser fallback without the desktop bridge.
  {
    delete globalThis.window;
    setGlobal('localStorage', makeLocalStorage());
    const m = await fresh('trainer-browser');
    const empty = await m.loadTrainerStore();
    eq(empty.settings.activeMode, 'cross', 'browser starts from defaults');
    const store = m.emptyTrainerStore();
    store.settings.activeMode = 'f2l';
    store.settings.f2l.slot = 'FL';
    store.settings.cross.crossOnly = false;
    store.modes.f2l.reps.push({ id: 'b1', timestamp: 10, timeMs: 1200, penalty: 'none', scramble: 'R U', caseId: 'F2L 1', caseName: 'F2L 1', slot: 'FL', preAuf: 'none', rotateY: 'none', crossColor: 'white', alg: '', displayMode: 'both' });
    eq(await m.saveTrainerStore(store), { ok: true }, 'browser save ok');
    const m2 = await fresh('trainer-browser-reload');
    const loaded = await m2.loadTrainerStore();
    eq(loaded.settings.activeMode, 'f2l', 'browser round-trips active mode');
    eq(loaded.settings.f2l.slot, 'FL', 'browser round-trips F2L slot');
    eq(loaded.settings.cross.crossOnly, false, 'browser round-trips Cross-only setting');
    eq(loaded.modes.f2l.reps.length, 1, 'browser round-trips F2L rep');
    eq(loaded.modes.f2l.caseStats['F2L 1'].attempts, 1, 'browser reload rebuilds case stats');
    eq(loaded.modes.f2l.slotStats['F2L 1'].FL, { reps: 1, clean: 1, ok: 1, best: 1200, recentAvg: 1200 }, 'browser reload rebuilds slot stats');
  }
} finally {
  restoreGlobals();
}

console.log(`trainerData tests passed (${checks} checks)`);

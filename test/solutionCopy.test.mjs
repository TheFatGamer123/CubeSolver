import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatSolutionMoves,
  formatSolutionSummary,
  formatStageHeading,
} from '../src/app/solutionCopy.js';

function samplePlan(overrides = {}) {
  return {
    crossColor: 'white',
    moveCount: 6,
    execSec: 2.5,
    recognitionSec: 0.5,
    estimatedSec: 3.0,
    tps: 2.4,
    moves: ['R', 'U', "R'", 'U\'', 'L', 'F2'],
    stages: [
      {
        type: 'cross',
        label: 'Cross (white)',
        moves: ['D', "R'", 'F'],
        moveCount: 3,
        execSec: 0.72,
        recognitionSec: 0.1,
        summary: 'Build the D cross.',
      },
      {
        type: 'f2l',
        label: 'Pair 1 · F2L 1',
        slot: 'FR',
        moves: ['D', 'L'],
        moveCount: 2,
        execSec: 1.1,
        recognitionSec: 0.35,
        summary: 'Corner starts at DFR, edge at D F.',
      },
      {
        type: 'pll',
        label: 'PLL skip',
        caseId: 'Skip',
        moves: [],
        moveCount: 0,
        execSec: 0.9,
        recognitionSec: 0.4,
        summary: 'No permutation needed.',
      },
    ],
    ...overrides,
  };
}

test('formatSolutionMoves conjugates white-cross moves into display orientation', () => {
  assert.equal(formatSolutionMoves(samplePlan()), "L D L' D' R F2");
});

test('formatSolutionMoves leaves yellow-cross moves untouched', () => {
  const plan = samplePlan({ crossColor: 'yellow', moves: ['D', "R'", 'F2', 'U'] });
  assert.equal(formatSolutionMoves(plan), "D R' F2 U");
});

test('formatSolutionMoves falls back to stage moves and handles empty plans', () => {
  const plan = samplePlan({ moves: undefined });
  assert.equal(formatSolutionMoves(plan), "U L' F U R");
  assert.equal(formatSolutionMoves({ crossColor: 'white', moves: [], stages: [] }), '');
  assert.equal(formatSolutionMoves(null), '');
  assert.equal(formatSolutionMoves('nope'), '');
});

test('formatSolutionMoves returns empty when every move is blank', () => {
  assert.equal(formatSolutionMoves({ crossColor: 'white', moves: ['', ' '] }), '');
});

test('formatStageHeading translates labels and slots for the display frame', () => {
  const f2l = samplePlan().stages[1];
  assert.equal(formatStageHeading(f2l, 'white'), 'Pair 1 · F2L 1 · FL slot');
  assert.equal(formatStageHeading(f2l, 'yellow'), 'Pair 1 · F2L 1 · FR slot');
  assert.equal(formatStageHeading({ type: 'cross', label: 'Build the D cross' }, 'white'), 'Build the U cross');
  assert.equal(formatStageHeading({ type: 'oll', label: '  OLL   edge  ' }, 'white'), 'OLL edge');
  assert.equal(formatStageHeading({ type: 'pll' }, 'white'), 'PLL');
  assert.equal(formatStageHeading({ type: 'f2l' }, 'white'), 'F2L');
  assert.equal(formatStageHeading({ type: 'custom' }, 'white'), 'Custom');
  assert.equal(formatStageHeading(null, 'white'), '');
});

test('formatStageHeading does not repeat a slot already present in the label', () => {
  const stage = { type: 'f2l', label: 'Pair 2 · FL slot', slot: 'FR' };
  assert.equal(formatStageHeading(stage, 'white'), 'Pair 2 · FL slot');
});

test('formatSolutionSummary writes scramble, timings, solution and stages', () => {
  const text = formatSolutionSummary(samplePlan(), {
    scramble: "R U R' U' F2 L D2",
    throwback: true,
  });
  const lines = text.split('\n');
  assert.equal(lines[0], 'CubeSolver solve summary');
  assert.equal(lines[1], "Scramble: R U R' U' F2 L D2");
  assert.match(lines[2], /^Scramble type: Throwback scramble/);
  assert.equal(lines[3], 'Cross color: white');
  assert.equal(lines[4], '6 moves · execution 2.50s · recognition 0.50s · estimated 3.00s · 2.4 TPS');
  assert.equal(lines[5], '');
  assert.equal(lines[6], 'Solution');
  assert.equal(lines[7], "L D L' D' R F2");
  assert.equal(lines[8], '');
  assert.equal(lines[9], 'Stages');
  assert.equal(lines[10], '1. Cross (white) — 3 moves · exec 0.72s · recognition 0.10s');
  assert.equal(lines[11], '   U L\' F');
  assert.equal(lines[12], '   Build the U cross.');
  assert.equal(lines[13], '2. Pair 1 · F2L 1 · FL slot — 2 moves · exec 1.10s · recognition 0.35s');
  assert.equal(lines[14], '   U R');
  assert.equal(lines[15], '   Corner starts at UFL, edge at U F.');
  assert.equal(lines[16], '3. PLL skip — 0 moves');
  assert.equal(lines[17], '   No permutation needed.');
});

test('formatSolutionSummary omits scramble and throwback lines when absent or false', () => {
  const text = formatSolutionSummary(samplePlan(), { throwback: false });
  assert.ok(!text.includes('Scramble:'));
  assert.ok(!text.includes('Throwback'));
  const bare = formatSolutionSummary(samplePlan());
  assert.ok(!bare.includes('Scramble'));
  assert.ok(!bare.includes('Throwback'));
});

test('formatSolutionSummary handles skipped stages, missing notes and loose whitespace', () => {
  const plan = samplePlan({
    moveCount: 1,
    execSec: 0.2,
    recognitionSec: 0,
    estimatedSec: undefined,
    tps: 0,
    moves: ['R'],
    stages: [
      {
        type: 'oll',
        label: '  OLL   ',
        moves: ['R'],
        moveCount: 1,
        execSec: 0,
        recognitionSec: 0,
        summary: '   ',
      },
      {
        type: 'pll',
        label: 'PLL skip',
        caseId: 'Skip',
        moves: [],
        moveCount: 0,
        execSec: 0.5,
        recognitionSec: 0.5,
        summary: 'Already solved.',
      },
    ],
  });
  const text = formatSolutionSummary(plan);
  assert.match(text, /^1 move · execution 0\.20s · recognition 0\.00s$/m);
  assert.match(text, /^1\. OLL — 1 move$/m);
  assert.match(text, /^2\. PLL skip — 0 moves$/m);
  assert.ok(!text.includes('exec 0.00s'));
  assert.ok(!text.includes('unknown'));
  assert.ok(!/^\s+$/m.test(text));
  assert.ok(!text.includes('TPS'));
});

test('formatSolutionSummary returns empty for missing plans', () => {
  assert.equal(formatSolutionSummary(null), '');
  assert.equal(formatSolutionSummary(undefined, { scramble: 'R' }), '');
});

test('formatSolutionSummary works with a minimal move-only plan', () => {
  const text = formatSolutionSummary({ crossColor: 'yellow', moves: ['R', 'U'] });
  assert.equal(text.split('\n')[0], 'CubeSolver solve summary');
  assert.match(text, /Cross color: yellow/);
  assert.match(text, /2 moves/);
  assert.match(text, /Solution\nR U/);
  assert.ok(!text.includes('Stages'));
});

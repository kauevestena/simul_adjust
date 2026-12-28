import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateDataset } from '../core/simulate.mjs';
import { run } from '../core/pipeline.mjs';
import { relativeFrame, toCanonical } from '../core/frames.mjs';

const close = (a, b, tol, msg) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= tol, `${msg}: ${a} vs ${b}`));
const data = simulateDataset({ seed: 3 });
const CASES = {
  estimated: {}, rigid: { scaleMode: 'rigid' }, preConverted: { preConvert: true },
  freeQuaternion: { rotation: 'quaternion', constrainRotation: false, scaleMode: 'rigid' }
};

for (const [name, cfg] of Object.entries(CASES)) {
  test(`canonical system (${name}): the two views are inverse of each other and use the units of the files`, () => {
    const r = run(data, cfg);
    assert.ok(r.ok, JSON.stringify(r.error));
    const T = relativeFrame(r, 'ts'), S = relativeFrame(r, 'sheet');
    assert.deepEqual([T.unit, S.unit], [data.tsUnit, data.refUnit]);
    assert.ok(Math.abs(T.lambda * S.lambda - 1) < 1e-12);
    for (const p of data.ref) close(toCanonical(S, toCanonical(T, [p.x, p.y, p.z])), [p.x, p.y, p.z], 1e-8, p.name);
    close(toCanonical(S, T.t), [0, 0, 0], 1e-8, 'origin of S');
    // observed points in the sheet system: within 2 cm of their printed position, in cm
    for (const q of r.points.filter(p => p.role === 'control')) {
      const e = data.ref[q.e], x = toCanonical(S, q.tsObs);
      close(x, [e.x, e.y, e.z], 2, `${q.name} printed`);
      // sheetObs inverts R by its transpose, exact only for a true rotation
      if (name !== 'freeQuaternion') close(x, q.sheetObs, 1e-8, `${q.name} sheetObs`);
    }
  });
}

test('canonical system: the inverse is exact even when R is not orthonormal', () => {
  const r = { pre: 1, tsUnit: 'm', refUnit: 'cm', params: { t: [1, -2, 3], lambda: 0.01, R: [[0, -1.02, 0.01], [0.99, 0, 0.03], [0, 0.02, 1]] } };
  const T = relativeFrame(r, 'ts'), S = relativeFrame(r, 'sheet');
  close(toCanonical(S, toCanonical(T, [18, 27, 5])), [18, 27, 5], 1e-10, 'round trip');
});

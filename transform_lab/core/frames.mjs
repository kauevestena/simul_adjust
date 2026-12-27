// The two coordinate systems of the lab, seen from either of them. The adjustment always
// estimates x_T = t + λ R x_S; choosing a canonical system only chooses the side from which
// that relation is read:
//   'ts'      canonical T, the other is S:   x_T = t  + λ  R  x_S
//   'sheet'   canonical S, the other is T:   x_S = t' + λ' R' x_T   (the inverse similarity)
// Sheet coordinates are in the reference unit, TS coordinates in the TS unit, whatever the
// working unit of the adjustment was (`pre` is 1 unless the reference was pre-converted).
import { invert, matvec } from './linalg.mjs';
import { allForms } from './rotations.mjs';

// { canonical, A, t, lambda, R, euler, unit }: x_canonical = t + A x_other, A = λR
export function relativeFrame(result, canonical = 'ts') {
  const { t, R, lambda } = result.params, k = lambda * result.pre;
  if (canonical !== 'sheet') return { canonical: 'ts', A: R.map(r => r.map(v => v * k)), t: t.slice(), lambda: k, R, euler: allForms(R).euler, unit: result.tsUnit, otherUnit: result.refUnit };
  // a true inverse, not the transpose: R is not exactly orthonormal when its constraints are off
  const Ri = invert(R), A = Ri.map(r => r.map(v => v / k));
  return { canonical: 'sheet', A, t: matvec(A, t).map(v => -v), lambda: 1 / k, R: Ri, euler: allForms(Ri).euler, unit: result.refUnit, otherUnit: result.tsUnit };
}

export const toCanonical = (frame, x) => matvec(frame.A, x).map((v, i) => v + frame.t[i]);

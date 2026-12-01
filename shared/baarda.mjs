// Shared Baarda (1968) & Teunissen (2006) hypothesis testing and B-method module.
// Pure ES module with zero external dependencies, verified against SciPy.
//
// Standard defaults:
//   - Global test (Overall Model Test, two-tailed): alphaGlobal = 0.05 (5%)
//   - 1D Data Snooping (w-test, two-sided):         alpha0 = 0.001 (0.1%), |w| > 3.290527
//   - Statistical Power (MDB / MDS / B-method):     power = 0.80 (80%), delta0 = 4.132148, lambda0 = 17.074647

export const BAARDA_DEFAULTS = Object.freeze({
  alphaGlobal: 0.05,
  alpha0: 0.001,
  power: 0.80,
});

// Standard normal CDF via positive-term Taylor series (accurate to machine precision for |x| <= 10).
export function normalCdf(x) {
  const z = Math.abs(x);
  if (z > 10) return x > 0 ? 1 : 0;
  let term = z;
  let sum = z;
  for (let i = 1; i < 1000; i++) {
    term *= (z * z) / (2 * i + 1);
    sum += term;
    if (term <= sum * Number.EPSILON) break;
  }
  const half = Math.min(0.5, (Math.exp((-z * z) / 2) / Math.sqrt(2 * Math.PI)) * sum);
  return x >= 0 ? 0.5 + half : 0.5 - half;
}

// Rational approximation (Acklam) refined to machine precision by two Newton steps.
export function normalQuantile(p) {
  if (!(p > 0 && p < 1)) throw new RangeError(`Probability p must be in (0, 1), got ${p}`);
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const pl = 0.02425;
  let x;
  if (p < pl) {
    const q = Math.sqrt(-2 * Math.log(p));
    x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
        ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  } else if (p <= 1 - pl) {
    const q = p - 0.5;
    const r = q * q;
    x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q /
        (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  } else {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
        ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  const invSqrt2Pi = 1 / Math.sqrt(2 * Math.PI);
  for (let i = 0; i < 2; i++) {
    const err = normalCdf(x) - p;
    const pdf = invSqrt2Pi * Math.exp(-0.5 * x * x);
    if (pdf > 0) x -= err / pdf;
  }
  return x;
}

export function logGamma(z) {
  const p = [
    676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012,
    9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (z < 0.5) return Math.log(Math.PI) - Math.log(Math.sin(Math.PI * z)) - logGamma(1 - z);
  z -= 1;
  let x = 0.99999999999980993;
  for (let i = 0; i < p.length; i++) x += p[i] / (z + i + 1);
  const t = z + p.length - 0.5;
  return Math.log(Math.sqrt(2 * Math.PI)) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}

export function regularizedGammaP(a, x) {
  if (x <= 0) return 0;
  if (a <= 0) return NaN;
  const gln = logGamma(a);
  const EPS = 1e-14;
  const ITMAX = 500;
  if (x < a + 1) {
    let ap = a;
    let sum = 1 / a;
    let del = sum;
    for (let n = 1; n <= ITMAX; n++) {
      ap += 1;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * EPS) break;
    }
    return sum * Math.exp(-x + a * Math.log(x) - gln);
  }
  let b = x + 1 - a;
  let c = 1 / 1e-300;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i <= ITMAX; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c;
    if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return 1 - Math.exp(-x + a * Math.log(x) - gln) * h;
}

export function chi2Cdf(x, dof) {
  if (!(dof > 0)) return NaN;
  if (x <= 0) return 0;
  return regularizedGammaP(dof / 2, x / 2);
}

export function chi2Inv(p, dof) {
  if (!(dof > 0)) return NaN;
  if (p <= 0) return 0;
  if (p >= 1) return Infinity;
  let lo = 0;
  let hi = Math.max(dof, 1);
  while (chi2Cdf(hi, dof) < p) hi *= 2;
  for (let i = 0; i < 120; i++) {
    const mid = (lo + hi) / 2;
    if (chi2Cdf(mid, dof) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

// Non-central chi-square CDF via Poisson-weighted central chi2 mixture expanded outward from mode k0.
export function nonCentralChi2Cdf(x, dof, lambda) {
  if (!(dof > 0) || !(lambda >= 0)) return NaN;
  if (x <= 0) return 0;
  if (lambda === 0) return chi2Cdf(x, dof);

  const halfLam = lambda / 2;
  const k0 = Math.floor(halfLam);
  const logHalfLam = Math.log(halfLam);
  const logPk0 = -halfLam + k0 * logHalfLam - logGamma(k0 + 1);
  const pk0 = Math.exp(logPk0);

  let sum = pk0 * chi2Cdf(x, dof + 2 * k0);
  const EPS = 1e-15;

  // Expand downward from mode k0
  let pk = pk0;
  for (let k = k0 - 1; k >= 0; k--) {
    pk *= (k + 1) / halfLam;
    const term = pk * chi2Cdf(x, dof + 2 * k);
    sum += term;
    if (pk < EPS && term <= sum * EPS) break;
  }

  // Expand upward from mode k0
  pk = pk0;
  for (let k = k0 + 1; k < k0 + 2000; k++) {
    pk *= halfLam / k;
    const term = pk * chi2Cdf(x, dof + 2 * k);
    sum += term;
    if (pk < EPS && term <= sum * EPS) break;
  }

  return Math.min(1, Math.max(0, sum));
}

export function nonCentralChi2Inv(p, dof, lambda) {
  if (!(dof > 0) || !(lambda >= 0)) return NaN;
  if (p <= 0) return 0;
  if (p >= 1) return Infinity;
  let lo = 0;
  let hi = Math.max(dof + lambda + 10 * Math.sqrt(2 * (dof + 2 * lambda)), 10);
  while (nonCentralChi2Cdf(hi, dof, lambda) < p) hi *= 2;
  for (let i = 0; i < 120; i++) {
    const mid = (lo + hi) / 2;
    if (nonCentralChi2Cdf(mid, dof, lambda) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

// 1D two-sided Baarda w-test critical value: z_{1 - alpha0/2}
export function wCritical(alpha0 = BAARDA_DEFAULTS.alpha0) {
  return normalQuantile(1 - alpha0 / 2);
}

// Exact two-sided non-centrality parameter delta0 solving:
//   Phi(-k - delta0) + 1 - Phi(k - delta0) = power,  with k = z_{1 - alpha0/2}, lambda0 = delta0^2
export function nonCentrality1D(alpha0 = BAARDA_DEFAULTS.alpha0, power = BAARDA_DEFAULTS.power) {
  if (!(alpha0 > 0 && alpha0 < 1) || !(power > alpha0 && power < 1)) {
    throw new RangeError(`Invalid (alpha0, power): (${alpha0}, ${power})`);
  }
  const critW = wCritical(alpha0);
  let lo = 0;
  let hi = Math.max(20, critW + 10);
  for (let i = 0; i < 80; i++) {
    const d = (lo + hi) / 2;
    const prob = normalCdf(-critW - d) + (1 - normalCdf(critW - d));
    if (prob < power) lo = d;
    else hi = d;
  }
  const delta0 = (lo + hi) / 2;
  return { delta0, lambda0: delta0 * delta0, critW };
}

// Baarda B-method for q-dimensional chi-square test coupled to (alpha0, power):
// Fixes lambda0 = delta0^2 and finds critical value crit = F^{-1}_{chi'^2(q, lambda0)}(1 - power)
// and implied significance level alphaQ = 1 - F_{chi^2(q)}(crit).
export function bMethod(q, alpha0 = BAARDA_DEFAULTS.alpha0, power = BAARDA_DEFAULTS.power) {
  if (!(q >= 1)) return { q, alpha0, power, delta0: NaN, lambda0: NaN, crit: NaN, alphaQ: NaN };
  const { delta0, lambda0, critW } = nonCentrality1D(alpha0, power);
  const crit = q === 1 ? critW * critW : nonCentralChi2Inv(1 - power, q, lambda0);
  const alphaQ = q === 1 ? alpha0 : Math.max(0, 1 - chi2Cdf(crit, q));
  return { q, alpha0, power, delta0, lambda0, crit, alphaQ };
}

export function bMethodPower(crit, q, lambda0) {
  if (!(q >= 1) || !(crit >= 0) || !(lambda0 >= 0)) return NaN;
  return Math.min(1, Math.max(0, 1 - nonCentralChi2Cdf(crit, q, lambda0)));
}


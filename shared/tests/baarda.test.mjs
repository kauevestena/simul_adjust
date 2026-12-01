import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  BAARDA_DEFAULTS,
  normalCdf,
  normalQuantile,
  chi2Cdf,
  chi2Inv,
  nonCentralChi2Cdf,
  nonCentralChi2Inv,
  wCritical,
  nonCentrality1D,
  bMethod,
  bMethodPower,
} from '../baarda.mjs';
import { noncentrality as preanalysisNoncentrality } from '../../network_preanalysis/network/reliability.mjs';

const close = (a, b, tol, msg = '') =>
  assert.ok(Math.abs(a - b) <= tol, `${msg}: expected ${b}, got ${a} (tol ${tol})`);

// Reference tables verified against SciPy (scipy.stats.norm, chi2, ncx2)
const SCIPY_BMETHOD = {
  '0.001_0.8': {
    k: 3.2905267315,
    delta0: 4.1321479651,
    rows: [
      [1, 10.82756617, 0.001],
      [2, 11.7299769, 0.0028370558],
      [3, 12.63347772, 0.005500158],
      [5, 14.44369973, 0.013023559],
      [10, 18.9871469, 0.04042624],
      [15, 23.55390571, 0.0730666],
      [30, 37.36800249, 0.16665887],
      [50, 55.98287458, 0.26041908],
      [100, 103.11410779, 0.39550566],
    ],
  },
  '0.001_0.9': {
    k: 3.2905267315,
    delta0: 4.572078297,
    rows: [
      [1, 10.82756617, 0.001],
      [2, 11.6827516, 0.0029048434],
      [3, 12.53974461, 0.0057454271],
      [5, 14.25892818, 0.014045687],
      [10, 18.58473829, 0.045865385],
      [15, 22.94565537, 0.085300534],
      [30, 36.19487644, 0.20176615],
      [50, 54.14334302, 0.31928635],
      [100, 99.87044971, 0.48484246],
    ],
  },
  '0.01_0.8': {
    k: 2.5758293035,
    delta0: 3.4174505334,
    rows: [
      [1, 6.6348966, 0.01],
      [2, 7.51858871, 0.023300176],
      [3, 8.40389733, 0.038361803],
      [5, 10.17949591, 0.070306161],
      [10, 14.64669394, 0.14548347],
      [15, 19.14997351, 0.2070181],
      [30, 32.82508384, 0.33018327],
      [50, 51.32163966, 0.42167834],
      [100, 98.2909267, 0.52962008],
    ],
  },
  '0.05_0.8': {
    k: 1.9599639845,
    delta0: 2.801581787,
    rows: [
      [1, 3.84145882, 0.05],
      [2, 4.70281272, 0.095235133],
      [3, 5.56611142, 0.13473746],
      [5, 7.30015835, 0.199257],
      [10, 11.68019624, 0.30702977],
      [15, 16.115847, 0.37439446],
      [30, 29.65550823, 0.48339405],
      [50, 48.04691507, 0.55209762],
      [100, 94.88279569, 0.62583316],
    ],
  },
  '0.0001_0.95': {
    k: 3.8905918864,
    delta0: 5.5354455134,
    rows: [
      [1, 15.13670523, 0.0001],
      [2, 15.97814057, 0.00033914925],
      [3, 16.82111489, 0.00076920347],
      [5, 18.51150588, 0.002369163],
      [10, 22.76154648, 0.011661807],
      [15, 27.04250512, 0.028391936],
      [30, 40.03772696, 0.10413564],
      [50, 57.63663256, 0.21364405],
      [100, 102.51327007, 0.41164601],
    ],
  },
};

test('BAARDA_DEFAULTS match Baarda (1968) & Teunissen (2006) standard', () => {
  assert.deepEqual(BAARDA_DEFAULTS, { alphaGlobal: 0.05, alpha0: 0.001, power: 0.8 });
});

test('normalCdf and normalQuantile round-trip to machine precision', () => {
  for (const p of [1e-6, 0.0005, 0.001, 0.025, 0.5, 0.8, 0.975, 0.9995, 1 - 1e-6]) {
    const z = normalQuantile(p);
    close(normalCdf(z), p, 1e-13, `round-trip p=${p}`);
  }
});

test('central and non-central chi2 CDF / Inv match SciPy reference values', () => {
  close(chi2Inv(0.025, 1), 0.000982069117, 1e-10, 'chi2Inv(0.025, 1)');
  close(chi2Inv(0.975, 1), 5.0238861873, 1e-9, 'chi2Inv(0.975, 1)');
  close(chi2Inv(0.025, 47), 29.9561956819, 1e-8, 'chi2Inv(0.025, 47)');
  close(chi2Inv(0.975, 47), 67.8206469843, 1e-8, 'chi2Inv(0.975, 47)');

  close(nonCentralChi2Cdf(10, 3, 17.0746), 0.1057346718, 1e-9, 'ncx2(10; 3, 17.0746)');
  close(nonCentralChi2Cdf(40, 10, 25), 0.6997648849, 1e-9, 'ncx2(40; 10, 25)');
  close(nonCentralChi2Cdf(1, 1, 0.5), 0.5712970104, 1e-9, 'ncx2(1; 1, 0.5)');
  close(nonCentralChi2Inv(0.2, 3, 17.074647), 12.63347772, 1e-6, 'ncx2Inv(0.2; 3, lam0)');
});

test('1D w-test, delta0, and B-method match SciPy across (alpha0, power, q)', () => {
  for (const [key, ref] of Object.entries(SCIPY_BMETHOD)) {
    const [a0, g0] = key.split('_').map(Number);
    close(wCritical(a0), ref.k, 1e-9, `${key} critW`);
    const nc = nonCentrality1D(a0, g0);
    close(nc.delta0, ref.delta0, 1e-9, `${key} delta0`);
    close(nc.lambda0, ref.delta0 ** 2, 1e-8, `${key} lambda0`);

    for (const [q, critRef, alphaQRef] of ref.rows) {
      const bm = bMethod(q, a0, g0);
      close(bm.crit, critRef, 1e-6, `${key} q=${q} crit`);
      close(bm.alphaQ, alphaQRef, 1e-7, `${key} q=${q} alphaQ`);
      close(bMethodPower(bm.crit, q, bm.lambda0), g0, 1e-8, `${key} q=${q} power`);
    }
  }
});

test('q=1 identity and parity with network_preanalysis noncentrality()', () => {
  const bm1 = bMethod(1, 0.001, 0.8);
  close(bm1.crit, wCritical(0.001) ** 2, 1e-10, 'q=1 crit == critW^2');
  close(bm1.alphaQ, 0.001, 1e-12, 'q=1 alphaQ == alpha0');
  close(bm1.delta0, preanalysisNoncentrality(0.001, 0.8), 1e-9, 'parity with network_preanalysis');
  close(nonCentrality1D(0.01, 0.9).delta0, preanalysisNoncentrality(0.01, 0.9), 1e-9, 'parity 0.01/0.9');
});

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function runInDomSandbox(relPath, extraGlobals = {}) {
  const code = readFileSync(path.join(REPO_ROOT, relPath), 'utf8').replace(
    /\bimport\s*\([^)]+\)/g,
    'Promise.resolve({})',
  );
  const stubEl = () => ({
    value: '',
    textContent: '',
    innerHTML: '',
    checked: false,
    disabled: false,
    className: '',
    style: {},
    dataset: {},
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    addEventListener() {},
    setAttribute() {},
    getAttribute() { return ''; },
    appendChild() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 100 }; },
  });
  const elements = Object.create(null);
  const ctx = {
    console,
    Math,
    Number,
    String,
    Array,
    Object,
    Map,
    Set,
    Error,
    isFinite,
    parseFloat,
    parseInt,
    JSON,
    URLSearchParams,
    localStorage: { getItem: () => null, setItem() {} },
    navigator: { language: 'en-US' },
    document: {
      documentElement: { lang: 'en', setAttribute() {}, getAttribute() { return ''; } },
      body: stubEl(),
      title: '',
      getElementById: (id) => elements[id] || (elements[id] = stubEl()),
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener() {},
      createElement: () => stubEl(),
    },
    window: { location: { search: '', href: 'http://localhost/' }, addEventListener() {} },
    ...extraGlobals,
  };
  ctx.window.window = ctx.window;
  ctx.globalThis = ctx;
  vm.runInNewContext(code, ctx, { filename: relPath });
  return ctx;
}

test('classic simulators (nivelamento, estacao_livre, rede_gravimetrica) use Baarda defaults & exact formulas', () => {
  for (const dir of ['nivelamento', 'estacao_livre', 'rede_gravimetrica']) {
    const ctx = runInDomSandbox(`${dir}/app.js`);
    const app = vm.runInContext('app', ctx);
    assert.equal(app.ALPHA_PCT, 5.0, `${dir} ALPHA_PCT`);
    assert.equal(app.ALPHA0_PCT, 0.1, `${dir} ALPHA0_PCT`);
    assert.equal(app.POWER_PCT, 80, `${dir} POWER_PCT`);
    close(app.CRIT_W_TEST, wCritical(0.001), 1e-9, `${dir} CRIT_W_TEST`);
    close(app.NON_CENTRALITY, nonCentrality1D(0.001, 0.8).delta0, 1e-9, `${dir} NON_CENTRALITY`);
    close(app.nonCentrality1D(0.001, 0.8), nonCentrality1D(0.001, 0.8).delta0, 1e-8, `${dir} nonCentrality1D(0.001,0.8)`);
    close(app.nonCentrality1D(0.05, 0.8), nonCentrality1D(0.05, 0.8).delta0, 1e-8, `${dir} nonCentrality1D(0.05,0.8)`);
  }
});

test('free_station fixes a priori w-test normalization, exact chi2, and Baarda defaults', () => {
  const html = readFileSync(path.join(REPO_ROOT, 'free_station/index.html'), 'utf8');
  assert.match(html, /id="alpha"[^>]*value="0\.05"/);
  assert.match(html, /id="alpha0"[^>]*value="0\.001"/);
  assert.match(html, /id="power"[^>]*value="0\.80"/);

  const ctx = runInDomSandbox('free_station/app.js');
  const chiFn = vm.runInContext('chi', ctx);
  const ncFn = vm.runInContext('nonCentrality1D', ctx);
  const adjustFn = vm.runInContext('adjust', ctx);

  close(chiFn(0.025, 1), chi2Inv(0.025, 1), 1e-9, 'free_station exact chi2Inv(0.025, 1)');
  close(chiFn(0.975, 1), chi2Inv(0.975, 1), 1e-9, 'free_station exact chi2Inv(0.975, 1)');
  close(ncFn(0.001, 0.8), nonCentrality1D(0.001, 0.8).delta0, 1e-8, 'free_station nonCentrality1D(0.001,0.8)');

  // 2D resection (4 observations - 3 unknowns => f = 1):
  // verify |w| uses a priori sigma_0 = 1 (v/sv), so it is NOT frozen to |w| = 1.000
  const I = {
    mode: 'dir',
    A: { E: 1000, N: 1000 },
    B: { E: 1200, N: 1000 },
    P0: { E: 1100, N: 1100 },
    dirA: (225 * Math.PI) / 180,
    dirB: (135 * Math.PI) / 180,
    SA: Math.hypot(100, 100) + 0.025,
    SB: Math.hypot(100, 100),
    ZA: Math.PI / 2,
    ZB: Math.PI / 2,
    sd: (3 * Math.PI) / (180 * 3600),
    sS: 0.003,
    sZ: (5 * Math.PI) / (180 * 3600),
    alpha: 0.05,
    alpha0: 0.001,
    power: 0.80,
    wlim: wCritical(0.001),
    delta: nonCentrality1D(0.001, 0.8).delta0,
  };
  const r = adjustFn(I);
  assert.equal(r.f, 1);
  assert.ok(r.s0 > 2, 'injected distance blunder inflates s0');
  const absWs = r.an.map((a) => Math.abs(a.w));
  assert.ok(Math.max(...absWs) > r.I.wlim, 'a priori w-test flags the 25mm blunder even when f=1');
  for (let i = 0; i < r.an.length; i++) {
    close(r.an[i].w, r.an[i].v / r.an[i].sv, 1e-12, `obs ${i} w === v/sv (not divided by s0)`);
  }
});

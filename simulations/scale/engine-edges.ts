/**
 * Engine behaviours that only show up at large numbers.
 * Run:  npx vite-node simulations/scale/engine-edges.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { breakEvenClients, forecastDemand, totalCost } from '../../packages/engine/src/index';

const out: Record<string, unknown> = {};

// 1. Break-even with a scale exponent other than 1 scans n = 1, 2, 3 ... up to 1,000,000.
//    Past that it answers null ("not reachable"), even when break-even exists.
{
  const model = { fixedMonthly: 5_000_000, variablePerClient: 20, scaleExponent: 0.999 };
  const arpu = 22;
  let t = performance.now();
  const capped = breakEvenClients(arpu, model);
  const msCapped = performance.now() - t;
  t = performance.now();
  const wider = breakEvenClients(arpu, model, 10_000_000);
  const msWider = performance.now() - t;
  const linear = breakEvenClients(arpu, { ...model, scaleExponent: 1 });
  out.breakEven = { model, arpu, defaultCap: capped, msDefaultCap: msCapped, withCap10M: wider, msCap10M: msWider, linearClosedForm: linear,
    checkAtWider: wider ? arpu * wider >= totalCost(wider, model) : null };
  console.log(`break-even, β = 0.999: default answer ${capped} (${msCapped.toFixed(0)} ms); with a 10M cap ${wider} (${msWider.toFixed(0)} ms); β = 1 closed form ${linear}`);
}

// 2. Constant-elasticity rebound: how far tasks multiply after a cumulative price fall.
{
  const rows: { priceFactor: number; elasticity: number; tasksMultiplier: number; spendMultiplier: number }[] = [];
  for (const pf of [0.8, 0.5, 0.314, 0.1]) for (const e of [0, 0.5, 1, 1.5, 2, 3]) rows.push({ priceFactor: pf, elasticity: e, tasksMultiplier: pf ** -e, spendMultiplier: pf ** (1 - e) });
  out.rebound = rows;
  console.log('rebound: tasks multiplier by cumulative price factor (rows) and elasticity (columns 0, 0.5, 1, 1.5, 2, 3)');
  for (const pf of [0.8, 0.5, 0.314, 0.1]) console.log(`  price × ${pf}: ${rows.filter((r) => r.priceFactor === pf).map((r) => r.tasksMultiplier.toFixed(1).padStart(7)).join('')}`);
  // The engine's own forecast at 10 years with fast deflation and high rebound.
  const f = forecastDemand({ tasksMonth1: 1_000_000, tokenCostPerTask: 0.01, otherCostPerTask: 0, growthPerMonth: 0.05, priceChangePerMonth: -0.05, reboundElasticity: 3, months: 120 });
  out.forecastExtreme = f.at(-1);
  console.log(`  forecastDemand 120 months, +5 %/month growth, −5 %/month price, ε = 3: month-120 tasks ${f.at(-1)!.tasks.toExponential(2)}, spend ${f.at(-1)!.tokenSpend.toExponential(2)} (month 1: ${f[0]!.tokenSpend})`);
}

// 3. Floating-point drift when summing a million money values (as the FOCUS aggregator does).
{
  let float = 0, exact = 0n;
  let x = 1234567;
  for (let i = 0; i < 1_000_000; i++) {
    x = (x * 1103515245 + 12345) % 2 ** 31;
    const cents4 = x % 10_000_000; // up to 999.9999 with 4 decimals
    float += cents4 / 10_000;
    exact += BigInt(cents4);
  }
  const exactNum = Number(exact) / 10_000;
  out.floatDrift = { rows: 1_000_000, floatSum: float, exactSum: exactNum, absoluteError: Math.abs(float - exactNum) };
  console.log(`float drift over 1M rows: total ${exactNum.toFixed(4)}, error ${Math.abs(float - exactNum).toExponential(2)} (currency units)`);
}

mkdirSync('simulations/results', { recursive: true });
writeFileSync('simulations/results/engine-edges.json', JSON.stringify(out, null, 1));
console.log('wrote simulations/results/engine-edges.json');

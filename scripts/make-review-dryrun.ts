/**
 * Writes a SYNTHETIC expert panel (eight made-up panellists, codes DRY-01 to
 * DRY-08) for the Activity 3 dry run: sealed answer files that the Expert
 * review screen's researcher view loads like real ones. Nobody answered these;
 * they exercise the instrument, the analysis and the thesis tables before the
 * real panel. Deterministic: the same seed always gives the same files.
 *
 *   npx vite-node scripts/make-review-dryrun.ts
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { CRITERIA, CROSS_CUTTING, LAYERS, TASKS, emptyResponse, sealResponse, type ReviewResponse } from '../apps/web/src/lib/review';

const OUT = 'apps/web/test/fixtures/review-dry-run';
let seed = 20261219;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)]!;

const PANEL: { discipline: string; experience: string }[] = [
  { discipline: 'FinOps', experience: '6 to 10 years' },
  { discipline: 'FinOps', experience: '3 to 5 years' },
  { discipline: 'IT service management', experience: 'Over 10 years' },
  { discipline: 'IT service management', experience: '6 to 10 years' },
  { discipline: 'Enterprise architecture', experience: 'Over 10 years' },
  { discipline: 'Enterprise architecture', experience: '6 to 10 years' },
  { discipline: 'Information security', experience: '6 to 10 years' },
  { discipline: 'Information security', experience: 'Over 10 years' },
];

/** Built-in weak spots, so the dry run shows what a "revise" result looks like. */
function rating(layer: string, criterion: string, discipline: string): number | null {
  if (criterion === 'fair' && rand() < 0.15) return null; // can't judge
  if (layer === 'L4' && criterion === 'security') return pick([2, 2, 2, 3]);
  if (layer === 'L1' && criterion === 'operationalised') return pick([2, 3, 3]);
  if (criterion === 'security' && discipline === 'Information security') return pick([2, 3, 3, 4]);
  return pick([3, 4, 4, 4]);
}

const COMMENTS: Record<string, string[]> = {
  L1: ['Autonomy levels are clear, but FiceCal only shows them indirectly through the success rate.', 'Would like an explicit escalation threshold in the tool.'],
  L4: ['Carbon is covered, but the layer says little about securing the compliance evidence itself.', 'Regulatory foresight is hard to rate without examples from Mauritius.'],
  L5: ['The board pack is the strongest part for a CFO audience.'],
};

async function main() {
  mkdirSync(OUT, { recursive: true });
  const files: string[] = [];
  for (const [k, p] of PANEL.entries()) {
    const code = `DRY-0${k + 1}`;
    const r: ReviewResponse = emptyResponse(`2027-01-1${k % 5}T09:00:00.000Z`, 'dry-run');
    r.consent = true;
    r.participant = { code, discipline: p.discipline, experience: p.experience, sector: 'Synthetic dry run' };
    for (const t of TASKS) {
      const wrong = t.id === 't2' && k % 4 === 3; // two panellists misread the pace chart
      r.tasks[t.id] = { outcome: wrong ? 'partly' : 'completed', check: wrong ? 0 : t.check.correct, ease: pick([5, 6, 6, 7]), comment: wrong ? 'Not sure which bar is the pace line.' : '' };
    }
    for (const l of LAYERS) {
      const a = r.layers[l.id];
      for (const c of CRITERIA) a.ratings[c.id] = rating(l.id, c.id, p.discipline);
      const contest = l.id === 'L2' && k % 3 === 0;
      a.cosoConfirm = contest ? false : true;
      a.cosoAlternative = contest ? ['Financial'] : [];
      a.comment = COMMENTS[l.id] && rand() < 0.5 ? pick(COMMENTS[l.id]!) : '';
    }
    for (const x of CROSS_CUTTING)
      r.crossCutting[x.id] = {
        relevance: pick([3, 4, 4]),
        placement: x.id === 'wtcv' && k % 4 === 1 ? 'own-layer' : 'cross-cutting',
        comment: x.id === 'wtcv' && k % 4 === 1 ? 'Workforce effects are big enough to deserve their own layer.' : '',
      };
    r.fiveLayers = { agreement: pick([4, 4, 5, 3]), comment: '' };
    // SUS: mostly positive, odd items high and even items low.
    r.sus = r.sus.map((_, i) => (i % 2 === 0 ? pick([4, 4, 5, 3]) : pick([1, 2, 2, 3])));
    r.open = { missing: k === 4 ? 'A link to ITSM change records for agent actions.' : '', barriers: k === 6 ? 'Getting FOCUS exports approved by the security team.' : '', other: '' };
    const sealed = await sealResponse(r, `2027-01-1${k % 5}T10:00:00.000Z`);
    const name = `ficecal-review-${code}-${sealed.hash!.slice(0, 8)}.json`;
    writeFileSync(`${OUT}/${name}`, JSON.stringify(sealed, null, 2) + '\n');
    files.push(name);
  }
  console.log(`Wrote ${files.length} synthetic answer files to ${OUT}`);
}
void main();

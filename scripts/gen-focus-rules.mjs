#!/usr/bin/env node
/**
 * Generate FiceCal's copy of the official FOCUS requirements model (the
 * machine-readable rules behind the FOCUS conformance validator) from a
 * checkout of the specification repository, plus the ISO 4217 list that the
 * official validator uses for CheckNationalCurrency.
 *
 *   git clone --depth 1 --branch v1.5 https://github.com/FinOps-Open-Cost-and-Usage-Spec/FOCUS_Spec.git
 *   git clone --depth 1 https://github.com/finopsfoundation/focus_validator.git
 *   node scripts/gen-focus-rules.mjs <FOCUS_Spec dir> <focus_validator dir> <out dir>
 *
 * Keeps only Active rules reachable from the dataset roots (Cost and Usage,
 * Contract Commitment, Invoice Detail, Billing Period; SKU Price has none),
 * and only the fields the checker needs. Rule text (MustSatisfy) is unmodified
 * (CC BY 4.0).
 */
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const [specDir, validatorDir, outDir] = process.argv.slice(2);
if (!specDir || !validatorDir || !outDir) {
  console.error('usage: gen-focus-rules.mjs <FOCUS_Spec dir> <focus_validator dir> <out dir>');
  process.exit(1);
}
const rel = join(specDir, 'specification/requirements_model/releases/1.5');
const details = JSON.parse(readFileSync(join(rel, 'model_details.json'), 'utf8'));
const datasets = JSON.parse(readFileSync(join(rel, 'model_datasets.json'), 'utf8')).ModelDatasets;
const conditions = JSON.parse(readFileSync(join(rel, 'conditions.json'), 'utf8')).Conditions;

const all = {};
(function walk(dir) {
  for (const f of readdirSync(dir).sort()) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (f.endsWith('.json')) Object.assign(all, JSON.parse(readFileSync(p, 'utf8')));
  }
})(join(rel, 'model_rules'));

const isRef = (e) => e && e.CheckFunction === 'CheckModelRule';
/** A requirement that is only references (AND of CheckModelRule, or one) becomes a list of children. */
function childrenOf(req) {
  if (isRef(req)) return [req.ModelRuleId];
  if (req && req.CheckFunction === 'AND' && req.Items.every(isRef)) return req.Items.map((i) => i.ModelRuleId);
  if (JSON.stringify(req ?? {}).includes('CheckModelRule')) throw new Error('mixed CheckModelRule requirement');
  return null;
}
const empty = (o) => !o || Object.keys(o).length === 0;

const rules = {};
const roots = {};
for (const name of ['CostAndUsage', 'ContractCommitment', 'InvoiceDetail', 'BillingPeriod']) {
  const root = datasets[name].ModelRules[0];
  roots[name] = root;
  const stack = [root];
  while (stack.length) {
    const id = stack.pop();
    if (rules[id]) continue;
    const r = all[id];
    if (!r) throw new Error(`missing rule ${id}`);
    if (r.Status !== 'Active') continue;
    const vc = r.ValidationCriteria;
    const kids = childrenOf(vc.Requirement);
    const out = {
      fn: r.Function,
      entity: r.EntityType,
      ref: r.Reference,
      kw: vc.Keyword,
      text: vc.MustSatisfy,
    };
    if (r.Type === 'Dynamic') out.dynamic = true;
    if (r.Conditions.length) out.gate = r.Conditions;
    if (kids) out.children = kids;
    else if (!empty(vc.Requirement)) out.req = vc.Requirement;
    if (!empty(vc.Condition)) out.when = vc.Condition;
    rules[id] = out;
    if (kids) stack.push(...kids);
  }
}

const header = {
  source: `FOCUS Specification v1.5 requirements model, ModelVersion ${details.ModelVersion ?? '1.5'} (github.com/FinOps-Open-Cost-and-Usage-Spec/FOCUS_Spec, tag v1.5, commit 09d09ab, specification/requirements_model/releases/1.5)`,
  license:
    'CC-BY-4.0. Copyright (c) Joint Development Foundation Projects, LLC, FOCUS Series and its contributors. Active rules reachable from the Cost and Usage, Contract Commitment, Invoice Detail and Billing Period datasets; rule text unmodified, fields reduced.',
  retrieved: '2026-12-19',
};
const model = {
  ...header,
  conditions: Object.fromEntries(Object.entries(conditions).map(([k, v]) => [k, v.Description])),
  roots,
  rules,
};
writeFileSync(join(outDir, 'requirements-model-1.5.json'), JSON.stringify(model) + '\n');

const codes = readFileSync(join(validatorDir, 'focus_validator/rules/currency_codes.csv'), 'utf8')
  .split('\n')
  .slice(1)
  .map((l) => l.split(',')[1]?.trim())
  .filter(Boolean)
  .sort();
writeFileSync(
  join(outDir, 'currency-codes.json'),
  JSON.stringify(
    {
      source: 'focus_validator/rules/currency_codes.csv (github.com/finopsfoundation/focus_validator, commit a144735): the ISO 4217 list the official validator uses for CheckNationalCurrency',
      license: 'MIT. Copyright (c) 2023 FinOps Foundation.',
      retrieved: '2026-12-19',
      codes,
    },
    null,
    1,
  ) + '\n',
);
console.log(`rules: ${Object.keys(rules).length}, conditions: ${Object.keys(conditions).length}, currencies: ${codes.length}`);

#!/usr/bin/env node
/**
 * Generate a FOCUS dataset column catalogue (JSON) from a checkout of the
 * official specification repository.
 *
 *   git clone --depth 1 --branch v1.5 https://github.com/FinOps-Open-Cost-and-Usage-Spec/FOCUS_Spec.git
 *   node scripts/gen-focus-dataset.mjs <FOCUS_Spec dir> <dataset folder> <out.json> "<Dataset name>"
 *
 * Reads specification/datasets/<dataset>/columns/*.md (in columns.mdpp order)
 * and keeps: Column ID, Display Name, Description, the Content Constraints
 * table and the Allowed Values table. Markdown links and emphasis are removed;
 * the text is otherwise unmodified (CC BY 4.0).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execSync } from 'node:child_process';

const [specDir, dataset, out, datasetName] = process.argv.slice(2);
if (!specDir || !dataset || !out || !datasetName) {
  console.error('usage: gen-focus-dataset.mjs <FOCUS_Spec dir> <dataset folder> <out.json> "<Dataset name>"');
  process.exit(1);
}
const colDir = join(specDir, 'specification/datasets', dataset, 'columns');
const order = [...readFileSync(join(colDir, 'columns.mdpp'), 'utf8').matchAll(/!INCLUDE "([^"]+)"/g)].map((m) => m[1]);

const clean = (s) =>
  s
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

function section(md, title) {
  const re = new RegExp(`^## ${title}\\s*$([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, 'm');
  return md.match(re)?.[1].trim() ?? '';
}

function tableRows(block) {
  return block
    .split('\n')
    .filter((l) => l.trim().startsWith('|'))
    .slice(2)
    .map((l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => clean(c)));
}

const columns = order.map((file) => {
  const md = readFileSync(join(colDir, file), 'utf8');
  const constraints = Object.fromEntries(tableRows(section(md, 'Content Constraints')).map(([k, v]) => [k, v]));
  const col = {
    id: section(md, 'Column ID'),
    displayName: section(md, 'Display Name'),
    description: clean(section(md, 'Description')),
    columnType: constraints['Column type'],
    featureLevel: constraints['Feature level'],
    allowsNulls: constraints['Allows nulls'] === 'True',
    dataType: constraints['Data type'],
    versionIntroduced: section(md, 'Version Introduced').split(/\s/)[0],
  };
  const allowed = section(md, 'Allowed Values');
  if (allowed) {
    // A table whose first column is "Value" lists the allowed values (other columns: sort order, description, use case).
    const head = allowed.split('\n').find((l) => l.trim().startsWith('|')) ?? '';
    const first = clean(head.trim().replace(/^\|/, '').split('|')[0] ?? '');
    const rows = tableRows(allowed);
    if ((first === 'Value' || first === col.displayName) && rows.length) col.allowedValues = rows.map((r) => r[0]);
  }
  return col;
});

const commit = execSync('git rev-parse --short HEAD', { cwd: specDir }).toString().trim();
const tag = execSync('git describe --tags --always', { cwd: specDir }).toString().trim();
const catalogue = {
  source: `FOCUS Specification ${tag}, ${datasetName} dataset (github.com/FinOps-Open-Cost-and-Usage-Spec/FOCUS_Spec, tag ${tag}, commit ${commit})`,
  license: 'CC-BY-4.0. Copyright (c) Joint Development Foundation Projects, LLC, FOCUS Series and its contributors. Extracted unmodified apart from removing Markdown links.',
  retrieved: new Date().toISOString().slice(0, 10),
  focusVersion: tag.replace(/^v/, ''),
  dataset: datasetName,
  columns,
};
writeFileSync(out, JSON.stringify(catalogue, null, 1) + '\n');
console.log(`${datasetName}: ${columns.length} columns → ${out}`);

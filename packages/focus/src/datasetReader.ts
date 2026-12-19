/**
 * Shared reading steps for a FOCUS dataset file: header check, FiceCal's row
 * checks and the official requirements model, then one call per row with a
 * column getter. Used by the Invoice Detail and Billing Period readers.
 */
import { CsvParser } from './csv';
import { DATASETS, type DatasetId } from './spec';
import { RuleChecker } from './rules';
import type { ConformanceReport, ModelDatasetId } from './conformance';
import { checkHeader, RowValidator, type HeaderReport, type RowIssue } from './validate';

export interface DatasetBase {
  focusVersion: string;
  rowCount: number;
  header: HeaderReport;
  issues: RowIssue[];
  /** True when all Mandatory columns exist and no FiceCal row check failed. */
  conforms: boolean;
  /** Results against the official FOCUS 1.5 requirements model. */
  conformance: ConformanceReport;
}

export type Cell = (column: string) => string;

export abstract class DatasetReader {
  private parser = new CsvParser((r) => this.addRecord(r));
  private header: string[] | null = null;
  private headerReport: HeaderReport | null = null;
  private validator: RowValidator | null = null;
  private rules: RuleChecker | null = null;
  private idx: Record<string, number> = {};
  protected rows = 0;

  constructor(private readonly dataset: DatasetId, private readonly model: ModelDatasetId) {}

  feed(chunk: string) {
    this.parser.feed(chunk);
  }

  addRecord(r: string[]) {
    if (!this.header) {
      this.header = r;
      this.headerReport = checkHeader(r, DATASETS[this.dataset]);
      this.validator = new RowValidator(r, DATASETS[this.dataset]);
      this.rules = new RuleChecker(this.model, r);
      r.forEach((h, i) => (this.idx[h.trim()] = i));
      return;
    }
    this.rows++;
    if (r.length !== this.header.length) this.validator!.wrongWidth(this.rows, r.length, this.header.length);
    this.validator!.check(r, this.rows);
    this.rules!.check(r, this.rows);
    this.onRow((c) => {
      const i = this.idx[c];
      return i === undefined ? '' : (r[i] ?? '');
    });
  }

  protected abstract onRow(cell: Cell): void;

  /** Ends the file and returns what every dataset report has. */
  protected base(): DatasetBase {
    this.parser.end();
    if (!this.header || !this.headerReport) throw new Error('The file is empty. A FOCUS file starts with a header row of column names.');
    const issues = this.validator!.result();
    return {
      focusVersion: '1.5',
      rowCount: this.rows,
      header: this.headerReport,
      issues,
      conforms: this.headerReport.missing.Mandatory.length === 0 && !issues.some((i) => i.severity === 'error'),
      conformance: this.rules!.finish(),
    };
  }
}

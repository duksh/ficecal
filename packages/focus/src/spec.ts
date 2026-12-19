/**
 * FOCUS 1.5 Cost and Usage column catalogue.
 * Generated from the official specification (see spec/cost-and-usage-1.5.json
 * for source, commit and CC-BY-4.0 attribution). Do not edit by hand.
 */
import spec from './spec/cost-and-usage-1.5.json';

export type FeatureLevel = 'Mandatory' | 'Recommended' | 'Conditional';
export type FocusDataType = 'String' | 'Decimal' | 'JSON' | 'Date/Time';

export interface FocusColumn {
  id: string;
  displayName: string;
  description: string;
  columnType: 'Dimension' | 'Metric';
  featureLevel: FeatureLevel;
  allowsNulls: boolean;
  dataType: FocusDataType;
  versionIntroduced: string;
  allowedValues?: string[];
  allowedValuesByCategory?: Record<string, string[]>;
}

export const FOCUS_VERSION = spec.focusVersion;
export const FOCUS_SPEC_SOURCE = spec.source;
export const FOCUS_SPEC_LICENSE = spec.license;
export const COST_AND_USAGE_COLUMNS = spec.columns as FocusColumn[];
export const COLUMN_BY_ID: ReadonlyMap<string, FocusColumn> = new Map(
  COST_AND_USAGE_COLUMNS.map((c) => [c.id, c]),
);

/** Custom (provider-specific) columns MUST start with "x_" in FOCUS. */
export const isCustomColumn = (name: string) => name.startsWith('x_');

/** The four FOCUS cost metrics, from "price list" to "what you pay". */
export const COST_METRICS = ['ListCost', 'ContractedCost', 'EffectiveCost', 'BilledCost'] as const;
export type CostMetric = (typeof COST_METRICS)[number];

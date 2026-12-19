/**
 * Versioned, hash-stamped scenario files — so every thesis figure can be
 * regenerated later, and any change to inputs is detectable (first step to
 * the Layer 5 tamper-evident audit trail).
 */

export const SCENARIO_SCHEMA_VERSION = '1.0.0';
export const ENGINE_VERSION = '0.1.0';

export interface ScenarioEnvelope<T = unknown> {
  schemaVersion: string;
  engineVersion: string;
  title: string;
  createdAt: string;
  currency: string;
  /** FX rates used, with date, e.g. { "USD->MUR": { rate: 46, asOf: "2026-12-01" } }. */
  fx?: Record<string, { rate: number; asOf: string; source?: string }>;
  dataVersions?: Record<string, string>;
  inputs: T;
  /** SHA-256 of canonical JSON of everything above (excluding hash). */
  hash?: string;
  /** Hash of the previous version, to chain edits. */
  previousHash?: string;
}

/** Deterministic JSON: object keys sorted, so the same content → same hash. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).filter((k) => obj[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`;
}

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function sealScenario<T>(s: Omit<ScenarioEnvelope<T>, 'hash'>): Promise<ScenarioEnvelope<T>> {
  const { hash: _ignored, ...body } = s as ScenarioEnvelope<T>;
  return { ...body, hash: await sha256Hex(canonicalJson(body)) };
}

export async function verifyScenario(s: ScenarioEnvelope): Promise<boolean> {
  if (!s.hash) return false;
  const { hash, ...body } = s;
  return (await sha256Hex(canonicalJson(body))) === hash;
}

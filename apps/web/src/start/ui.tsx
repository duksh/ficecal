/** Small pieces shared by the #/start screens. */
import { useState } from 'react';
import type { Strings } from './strings';
import type { Evidence } from './cloudCheck';
import { shareUrl, type Shared } from './share';

export function Badge({ kind, label }: { kind: 'good' | 'info' | 'warn' | 'bad'; label: string }) {
  const icon = { good: '✓', info: 'i', warn: '!', bad: '✕' }[kind];
  return (
    <p className={`fd-badge fd-${kind}`}>
      <span aria-hidden="true" className="fd-icon">{icon}</span> {label}
    </p>
  );
}

export function Chip({ t, e }: { t: Strings; e: Evidence }) {
  return <span className={`fd-chip fd-chip-${e}`}>{t.evidence[e]}</span>;
}

export function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="fd-kpi">
      <span>{label}</span>
      <strong>{value}</strong>
      {sub && <small>{sub}</small>}
    </div>
  );
}

export function ShareBox({ t, shared }: { t: Strings; shared: Shared }) {
  const [copied, setCopied] = useState(false);
  const url = shareUrl(shared);
  const copy = async () => {
    try {
      await navigator.clipboard?.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="fd-share">
      <label>
        <span>{t.verdict.shareLabel}</span>
        <input readOnly value={url} onFocus={(e) => e.target.select()} />
      </label>
      <button type="button" className="fd-btn fd-primary" onClick={copy}>{copied ? t.verdict.copied : t.verdict.copy}</button>
      <span role="status" className="fd-sr">{copied ? t.verdict.copied : ''}</span>
    </div>
  );
}

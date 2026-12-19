import type { EvidenceLevel } from '@ficecal/engine';

const TEXT: Record<EvidenceLevel, { label: string; title: string }> = {
  cited: { label: 'Cited', title: 'From a peer-reviewed source or official specification' },
  practitioner: { label: 'Practitioner', title: 'From an industry body or vendor documentation' },
  assumed: { label: 'Assumed', title: 'A modelling assumption with no external source yet: replace with your own figure' },
  user: { label: 'Your input', title: 'Supplied by you' },
};

export function EvidenceChip({ level }: { level: EvidenceLevel }) {
  const t = TEXT[level];
  return (
    <span className={`chip chip-${level}`} title={t.title}>
      {t.label}
    </span>
  );
}

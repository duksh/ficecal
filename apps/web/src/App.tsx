import { useEffect, useState } from 'react';
import { UseCaseCheck } from './screens/UseCaseCheck';
import { Home } from './screens/Home';
import { Learn } from './screens/Learn';
import { ComingSoon } from './screens/ComingSoon';
import { FocusExplorer } from './screens/FocusExplorer';
import { InvestmentCase } from './screens/InvestmentCase';
import { ModelLab } from './screens/ModelLab';
import { EvidenceImport } from './screens/EvidenceImport';
import { BoardPack } from './screens/BoardPack';
import { ExpertReview } from './screens/ExpertReview';
import { FICECAL_RELEASE } from './lib/release';
import { StartApp } from './start/StartApp';

export type Route = 'home' | 'use-case' | 'focus' | 'investment' | 'lab' | 'board' | 'evidence' | 'review' | 'learn' | 'start';

const NAV: { route: Route; label: string }[] = [
  { route: 'home', label: 'Home' },
  { route: 'use-case', label: 'AI Use-Case Check' },
  { route: 'focus', label: 'FOCUS Explorer' },
  { route: 'investment', label: 'Investment Case' },
  { route: 'lab', label: 'Model Lab' },
  { route: 'evidence', label: 'Evidence (VEST)' },
  { route: 'board', label: 'Board pack' },
  { route: 'review', label: 'Expert review' },
  { route: 'learn', label: 'Learn' },
];

const readRoute = (): Route => {
  const raw = window.location.hash.replace('#/', '');
  // #/start is the executive front door: hidden from NAV while the panel release is frozen.
  if (raw === 'start' || raw.startsWith('start?')) return 'start';
  const r = raw as Route;
  return NAV.some((n) => n.route === r) ? r : 'home';
};

export function App() {
  const [route, setRoute] = useState<Route>(readRoute);
  useEffect(() => {
    const onHash = () => {
      setRoute(readRoute());
      document.getElementById('main')?.focus();
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  if (route === 'start') return <StartApp />;

  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="site-head">
        <a className="brand" href="#/home">
          FiceCal <span className="badge">v2 preview</span>
        </a>
        <nav aria-label="Main">
          <ul>
            {NAV.map((n) => (
              <li key={n.route}>
                <a href={`#/${n.route}`} aria-current={route === n.route ? 'page' : undefined}>
                  {n.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main id="main" tabIndex={-1}>
        {route === 'home' && <Home />}
        {route === 'use-case' && <UseCaseCheck />}
        {route === 'focus' && <FocusExplorer />}
        {route === 'investment' && <InvestmentCase />}
        {route === 'lab' && <ModelLab />}
        {route === 'evidence' && <EvidenceImport />}
        {route === 'board' && <BoardPack />}
        {route === 'review' && <ExpertReview />}
        {route === 'learn' && <Learn />}
      </main>
      <footer className="site-foot">
        <p>
          FiceCal {FICECAL_RELEASE} · engine and method are open: <a href="https://github.com/duksh/ficecal">github.com/duksh/ficecal</a> ·{' '}
          <strong>No tracking. Nothing you type leaves your browser.</strong>
        </p>
        <p>
          Decision support only. Validate important decisions against your billing data. FiceCal v1 remains at{' '}
          <a href="https://duksh.github.io">duksh.github.io</a>.
        </p>
      </footer>
    </>
  );
}

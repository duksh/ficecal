import { useEffect, useState } from 'react';
import { UseCaseCheck } from './screens/UseCaseCheck';
import { Home } from './screens/Home';
import { Learn } from './screens/Learn';
import { ComingSoon } from './screens/ComingSoon';

export type Route = 'home' | 'use-case' | 'focus' | 'investment' | 'lab' | 'learn';

const NAV: { route: Route; label: string }[] = [
  { route: 'home', label: 'Home' },
  { route: 'use-case', label: 'AI Use-Case Check' },
  { route: 'focus', label: 'FOCUS Explorer' },
  { route: 'investment', label: 'Investment Case' },
  { route: 'lab', label: 'Model Lab' },
  { route: 'learn', label: 'Learn' },
];

const readRoute = (): Route => {
  const r = window.location.hash.replace('#/', '') as Route;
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
        {route === 'focus' && <ComingSoon title="FOCUS Explorer" text="Drop in a FOCUS 1.5 billing file (for example the Google Cloud BigQuery FOCUS export) and see effective cost per million tokens, cache hit rate, commitment coverage and unit costs. The file is analysed inside your browser and never uploaded." />}
        {route === 'investment' && <ComingSoon title="Investment Case" text="Compare the naive FinOps ROI with the Workforce-Adjusted ROI (severance, reskilling, redeployment, augmentation and rework), including what happens if only half the planned savings arrive." />}
        {route === 'lab' && <ComingSoon title="Model Lab" text="For researchers and expert reviewers: the assumption register, sensitivity charts, and loading saved scenario files to reproduce any result." />}
        {route === 'learn' && <Learn />}
      </main>
      <footer className="site-foot">
        <p>
          FiceCal v2 preview · engine and method are open: <a href="https://github.com/duksh/ficecal">github.com/duksh/ficecal</a> ·{' '}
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

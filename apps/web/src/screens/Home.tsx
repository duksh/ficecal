export function Home() {
  return (
    <section className="screen" aria-labelledby="home-title">
      <header className="screen-head">
        <h1 id="home-title">What do you want to find out?</h1>
        <p>
          FiceCal helps you decide whether cloud and AI spending is worth it: in cost, in carbon, and for your people. It follows the
          FinOps Foundation's <abbr title="FinOps Open Cost and Usage Specification">FOCUS</abbr> 1.5 standard.
        </p>
      </header>
      <ul className="cards">
        <li>
          <a className="card" href="#/start">
            <h2>Will my business make money? And when?</h2>
            <p>Break-even, months to get there and the cash it takes, with your cloud and AI costs feeding in. Start here if you are new.</p>
            <span className="card-for">For founders, owners and boards</span>
          </a>
        </li>
        <li>
          <a className="card" href="#/use-case">
            <h2>Is this AI use case worth it?</h2>
            <p>Cost per task and per successful outcome, against doing it by hand. Takes about 3 minutes.</p>
            <span className="card-for">For business owners, managers and executives</span>
          </a>
        </li>
        <li>
          <a className="card" href="#/focus">
            <h2>Where is our cloud and AI money going?</h2>
            <p>Check a FOCUS billing export, see real savings and AI token costs. Private: the file stays in your browser.</p>
            <span className="card-for">For FinOps and DevOps practitioners</span>
          </a>
        </li>
        <li>
          <a className="card" href="#/investment">
            <h2>What is the real return, including people?</h2>
            <p>Naive ROI versus Workforce-Adjusted ROI, and what happens if the savings don't all arrive.</p>
            <span className="card-for">For CFOs and boards</span>
          </a>
        </li>
        <li>
          <a className="card" href="#/lab">
            <h2>Can I check and reproduce the model?</h2>
            <p>Which assumptions matter most, how sure each result is (Monte Carlo), and reproducing saved scenarios.</p>
            <span className="card-for">For researchers and expert reviewers</span>
          </a>
        </li>
        <li>
          <a className="card" href="#/board">
            <h2>What do I tell the board?</h2>
            <p>One page: value you can book, risk status for each AAPGF layer, the assumptions behind it and a tamper-evident audit log.</p>
            <span className="card-for">For CFOs, sponsors and boards</span>
          </a>
        </li>
        <li>
          <a className="card" href="#/review">
            <h2>Does the framework hold up?</h2>
            <p>The structured expert review of the five AAPGF layers and of FiceCal, with content validity and usability scoring.</p>
            <span className="card-for">For the research panel</span>
          </a>
        </li>
      </ul>
    </section>
  );
}

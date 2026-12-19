export function Learn() {
  return (
    <section className="screen prose" aria-labelledby="learn-title">
      <h1 id="learn-title">Learn</h1>
      <h2>Cost per token is not cost per task</h2>
      <p>
        A model's price list tells you the cost of a <em>token</em>. But one task, like answering a support ticket, may need several model calls,
        hidden reasoning tokens, retrieval, checks and sometimes a person to fix a mistake. FiceCal climbs this ladder:
        <strong> cost per token → cost per task → cost per successful outcome → value</strong>, following the Tokenomics Foundation's draft
        vocabulary.
      </p>
      <h2>The four FOCUS costs</h2>
      <ul>
        <li><strong>ListCost</strong>: the public "sticker" price.</li>
        <li><strong>ContractedCost</strong>: after your negotiated discounts.</li>
        <li><strong>BilledCost</strong>: what lands on this month's invoice.</li>
        <li><strong>EffectiveCost</strong>: with upfront and commitment payments spread over time. Use this for unit costs.</li>
      </ul>
      <h2>Evidence labels</h2>
      <p>
        Every number FiceCal assumes is labelled <em>Cited</em>, <em>Practitioner</em>, <em>Assumed</em> or <em>Your input</em>, so you can see
        what to verify first.
      </p>
      <h2>Privacy</h2>
      <p>FiceCal v2 has no analytics, no cookies and no server. Everything is calculated in your browser.</p>
      <h2>Sources</h2>
      <ul>
        <li><a href="https://focus.finops.org/docs/specification/v1-5/">FinOps Foundation: FOCUS Specification v1.5</a></li>
        <li><a href="https://www.tokeneconomics.com/what-is-ai-tokenomics/">Tokenomics Foundation: What is AI Tokenomics</a> (draft, 2026)</li>
        <li><a href="https://github.com/duksh/ficecal/blob/develop/docs/model-spec.md">FiceCal model specification</a></li>
      </ul>
      <h2>About</h2>
      <p>
        Built by Duksh Koonjoobeeharry as part of DBA research at the Open University of Mauritius on the Agentic AI Productivity and Governance
        Framework (AAPGF).
      </p>
    </section>
  );
}

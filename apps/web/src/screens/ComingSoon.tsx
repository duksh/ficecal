export function ComingSoon({ title, text }: { title: string; text: string }) {
  return (
    <section className="screen" aria-labelledby="soon-title">
      <header className="screen-head">
        <h1 id="soon-title">{title}</h1>
        <p className="badge">Coming in a later milestone</p>
        <p>{text}</p>
      </header>
    </section>
  );
}

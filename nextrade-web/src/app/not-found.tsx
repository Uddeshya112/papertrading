import Link from "next/link";

export default function NotFound() {
  return (
    <main className="auth-route">
      <section className="auth-modal" aria-labelledby="not-found-title">
        <div className="modal-brand">
          T<span>G</span>
        </div>
        <p className="section-kicker">PAGE NOT FOUND · 404</p>
        <h1 id="not-found-title">This page doesn&apos;t exist</h1>
        <p className="modal-copy">
          The route you requested isn&apos;t part of TradeGuru AI. Return to the main dashboard to continue paper trading.
        </p>
        <Link className="button button-dark" href="/">
          Back to TradeGuru AI
        </Link>
      </section>
    </main>
  );
}

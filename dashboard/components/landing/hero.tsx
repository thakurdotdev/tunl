import { HeroInteractive } from "@/components/landing/hero-interactive";
import Link from "next/link";

export function Hero() {
  return (
    <section className="hero" aria-labelledby="hero-heading">
      <div className="wrap hero-shell">
        <HeroInteractive
          header={
            <>
              <h1 id="hero-heading">
                Localhost, public with one <span className="h1-mono">ssh</span> command.
              </h1>
              <p className="lead">
                Reverse tunnels on the OpenSSH you already have. Expose local servers to HTTPS with
                no binary to install, no daemon, and no account for your first tunnel.
              </p>
            </>
          }
          actions={
            <div className="actions">
              <Link className="btn hero-primary" href="/dashboard">
                Open dashboard <span aria-hidden="true">→</span>
              </Link>
              <Link className="text-link" href="/login">
                Reserve a subdomain
              </Link>
            </div>
          }
        />

        <ul className="facts" aria-label="Highlights">
          <li>
            <b>Nothing to install</b>
            <span>macOS, Linux &amp; Windows</span>
          </li>
          <li>
            <b>HTTPS by default</b>
            <span>Valid TLS cert on every tunnel</span>
          </li>
          <li>
            <b>WebSockets &amp; HMR</b>
            <span>Upgrades, SSE and hot reload</span>
          </li>
          <li>
            <b>Free in preview</b>
            <span>Reserved names included</span>
          </li>
        </ul>
      </div>
    </section>
  );
}

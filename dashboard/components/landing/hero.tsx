import { CopyButton } from "@/components/landing/copy-button";
import { SSH_COMMAND } from "@/components/landing/constants";
import Link from "next/link";

const SAMPLE_LOGS = [
  { method: "GET", path: "/", status: "200", ms: "14ms", tone: "m-get", statusTone: "s-ok" },
  {
    method: "WS",
    path: "/_next/hmr",
    status: "101",
    ms: "open",
    tone: "m-ws",
    statusTone: "s-ws",
  },
  {
    method: "POST",
    path: "/api/webhooks/stripe",
    status: "200",
    ms: "34ms",
    tone: "m-post",
    statusTone: "s-ok",
  },
] as const;

export function Hero() {
  return (
    <section className="hero" aria-labelledby="hero-heading">
      <div className="wrap hero-shell">
        <div className="hero-grid">
          <div className="hero-copy">
            <h1 id="hero-heading">
              Make localhost public with <span className="h1-mono">ssh</span>.
            </h1>
            <p className="lead">Zero-install reverse tunnels over OpenSSH.</p>

            <div className="actions">
              <Link className="btn hero-primary" href="/dashboard">
                Open dashboard <span aria-hidden="true">→</span>
              </Link>
              <Link className="text-link" href="/login">
                Reserve a name
              </Link>
            </div>
          </div>

          <div className="hero-term" role="region" aria-label="Example SSH tunnel session">
            <div className="hero-term-cmd">
              <span className="hero-term-sigil" aria-hidden="true">
                $
              </span>
              <code>{SSH_COMMAND}</code>
              <CopyButton text={SSH_COMMAND} />
            </div>

            <div className="hero-term-out">
              <div className="hero-term-url">
                <span className="hero-url-val">https://frosty-pine.tunl.online</span>
                <span className="hero-live">live</span>
              </div>

              <div className="hero-logs" aria-label="Sample tunnel requests">
                {SAMPLE_LOGS.map((entry) => (
                  <div key={`${entry.method}-${entry.path}`} className="hero-log">
                    <span className={entry.tone}>{entry.method}</span>
                    <span className="hero-log-path">{entry.path}</span>
                    <span className={entry.statusTone}>{entry.status}</span>
                    <span className="hero-log-ms">{entry.ms}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <ul className="facts" aria-label="Highlights">
          <li>macOS, Linux &amp; Windows</li>
          <li>Automatic HTTPS</li>
          <li>WebSockets &amp; HMR</li>
          <li>Free in preview</li>
        </ul>
      </div>
    </section>
  );
}

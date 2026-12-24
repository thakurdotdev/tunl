"use client";

import { Check, Copy, Play } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";

const PORTS = ["3000", "5173", "8000", "8080"] as const;

type LogEntry = {
  id: number;
  method: string;
  path: string;
  status: string;
  ms: string;
  methodTone: "t-g" | "t-w" | "t-i";
  statusTone: "t-g" | "t-i" | "t-e";
  animate: boolean;
};

const INITIAL_LOGS: LogEntry[] = [
  {
    id: 1,
    method: "GET",
    path: "/",
    status: "200",
    ms: "14ms",
    methodTone: "t-g",
    statusTone: "t-g",
    animate: false,
  },
  {
    id: 2,
    method: "GET",
    path: "/assets/app.js",
    status: "200",
    ms: "8ms",
    methodTone: "t-g",
    statusTone: "t-g",
    animate: false,
  },
  {
    id: 3,
    method: "WS",
    path: "/_next/hmr",
    status: "101",
    ms: "open",
    methodTone: "t-i",
    statusTone: "t-i",
    animate: false,
  },
  {
    id: 4,
    method: "POST",
    path: "/api/webhooks/stripe",
    status: "200",
    ms: "34ms",
    methodTone: "t-w",
    statusTone: "t-g",
    animate: false,
  },
  {
    id: 5,
    method: "GET",
    path: "/api/v1/users",
    status: "200",
    ms: "12ms",
    methodTone: "t-g",
    statusTone: "t-g",
    animate: false,
  },
];

const SAMPLE_QUEUE: Omit<LogEntry, "id" | "animate">[] = [
  {
    method: "POST",
    path: "/api/webhooks/github",
    status: "200",
    ms: "29ms",
    methodTone: "t-w",
    statusTone: "t-g",
  },
  {
    method: "GET",
    path: "/api/health",
    status: "200",
    ms: "5ms",
    methodTone: "t-g",
    statusTone: "t-g",
  },
  {
    method: "GET",
    path: "/dashboard",
    status: "304",
    ms: "18ms",
    methodTone: "t-g",
    statusTone: "t-i",
  },
  {
    method: "POST",
    path: "/auth/callback",
    status: "302",
    ms: "21ms",
    methodTone: "t-w",
    statusTone: "t-i",
  },
  {
    method: "GET",
    path: "/api/missing",
    status: "404",
    ms: "7ms",
    methodTone: "t-g",
    statusTone: "t-e",
  },
];

const MAX_LOGS = 5;

export function HeroInteractive({ header, actions }: { header: ReactNode; actions: ReactNode }) {
  const [port, setPort] = useState<string>("3000");
  const [picker, setPicker] = useState(false);
  const [tab, setTab] = useState<"term" | "inspect">("term");
  const [logs, setLogs] = useState<LogEntry[]>(INITIAL_LOGS);
  const [copied, setCopied] = useState(false);

  const sampleIdxRef = useRef(0);
  const nextIdRef = useRef(INITIAL_LOGS.length + 1);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const command = `ssh ${picker ? "-t " : ""}-R 80:localhost:${port} -p 2222 tunl.online`;

  const announce = (message: string) => {
    const live = document.getElementById("landing-live");
    if (live) live.textContent = message;
  };

  const finishCopy = (ok: boolean) => {
    setCopied(ok);
    announce(
      ok ? `Copied command: ${command}` : "Copy failed. Select the command and copy it manually.",
    );
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 1500);
  };

  const fallbackCopy = () => {
    const ta = document.createElement("textarea");
    ta.value = command;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;opacity:0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    document.body.removeChild(ta);
    finishCopy(ok);
  };

  const handleCopy = () => {
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(command).then(() => finishCopy(true), fallbackCopy);
    } else {
      fallbackCopy();
    }
  };

  const handleTestRequest = () => {
    const next = SAMPLE_QUEUE[sampleIdxRef.current % SAMPLE_QUEUE.length];
    sampleIdxRef.current += 1;
    const entry: LogEntry = {
      ...next,
      id: nextIdRef.current++,
      animate: true,
    };
    setLogs((prev) => {
      const updated = [...prev, entry];
      return updated.length > MAX_LOGS ? updated.slice(updated.length - MAX_LOGS) : updated;
    });
    if (tab !== "term") setTab("term");
  };

  return (
    <div className="hero-grid">
      <div className="hero-copy">
        {header}

        <div className="hero-cmd-wrap">
          <div className="hero-cmd">
            <span className="hero-cmd-sigil" aria-hidden="true">
              $
            </span>
            <code aria-label="SSH reverse tunnel command">
              ssh {picker ? <span className="hero-cmd-flag">-t </span> : null}
              -R 80:localhost:<span className="hero-cmd-port">{port}</span> -p 2222 tunl.online
            </code>
            <button
              className="hero-copy-btn"
              type="button"
              onClick={handleCopy}
              aria-label={copied ? "Command copied" : "Copy SSH command"}
              title={copied ? "Copied" : "Copy command"}
              data-copied={copied || undefined}
            >
              {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
            </button>
          </div>

          <div className="hero-cmd-meta">
            <div className="hero-ports" role="group" aria-label="Choose local port">
              <span>port:</span>
              {PORTS.map((p) => (
                <button
                  key={p}
                  className="hero-port-opt"
                  type="button"
                  aria-pressed={port === p}
                  onClick={() => setPort(p)}
                >
                  {p}
                </button>
              ))}
            </div>

            <label className="hero-flag-toggle">
              <input
                type="checkbox"
                checked={picker}
                onChange={(e) => setPicker(e.target.checked)}
              />
              <span>-t picker</span>
            </label>
          </div>
        </div>

        {actions}
      </div>

      <div className="hero-stage-card">
        <div className="hero-stage-bar">
          <div className="hero-stage-tabs" role="tablist" aria-label="Tunnel output preview">
            <button
              id="hero-tab-term"
              className="hero-s-tab"
              type="button"
              role="tab"
              aria-selected={tab === "term"}
              aria-controls="hero-panel-term"
              onClick={() => setTab("term")}
            >
              Terminal
            </button>
            <button
              id="hero-tab-inspect"
              className="hero-s-tab"
              type="button"
              role="tab"
              aria-selected={tab === "inspect"}
              aria-controls="hero-panel-inspect"
              onClick={() => setTab("inspect")}
            >
              Inspector
            </button>
          </div>

          <button className="hero-stage-ping" type="button" onClick={handleTestRequest}>
            <Play aria-hidden="true" />
            <span>test req</span>
          </button>
        </div>

        <div className="hero-stage-body">
          <div
            id="hero-panel-term"
            className="hero-term-pane"
            role="tabpanel"
            aria-labelledby="hero-tab-term"
            hidden={tab !== "term"}
          >
            <p className="hero-t-cmd">
              <span className="t-g">$</span> {command}
            </p>
            <hr className="hero-t-rule" />
            <dl className="hero-t-kv">
              <dt>Forwarding</dt>
              <dd className="t-w">localhost:{port}</dd>
              <dt>Public URL</dt>
              <dd className="t-g">https://frosty-pine.tunl.online</dd>
              <dt>Inspector</dt>
              <dd className="t-i">tunl.online/inspect/frosty-pine</dd>
            </dl>
            <hr className="hero-t-rule" />
            <div className="hero-t-logs" aria-live="polite">
              {logs.map((l) => (
                <div key={l.id} className={`hero-t-row${l.animate ? " new" : ""}`}>
                  <span className={l.methodTone}>{l.method}</span>
                  <span className="hero-t-path">{l.path}</span>
                  <span className={l.statusTone}>{l.status}</span>
                  <span className="hero-t-ms">{l.ms}</span>
                </div>
              ))}
            </div>
          </div>

          <div
            id="hero-panel-inspect"
            className="hero-insp-pane"
            role="tabpanel"
            aria-labelledby="hero-tab-inspect"
            hidden={tab !== "inspect"}
          >
            <div className="hero-insp-head">
              <span>
                <span className="t-w">POST</span> /api/webhooks/stripe
              </span>
              <span className="t-g">200 OK · 34ms</span>
            </div>
            <dl className="hero-insp-grid">
              <dt>Host</dt>
              <dd>frosty-pine.tunl.online</dd>
              <dt>Forward</dt>
              <dd>localhost:{port}</dd>
              <dt>Content</dt>
              <dd>application/json</dd>
              <dt>Client</dt>
              <dd>54.187.174.169</dd>
            </dl>
            <pre className="hero-insp-json">
              <code>
                {"{\n  "}
                <span className="t-i">&quot;id&quot;</span>
                {": "}
                <span className="t-g">&quot;evt_3Q9xK2LkdIw&quot;</span>
                {",\n  "}
                <span className="t-i">&quot;type&quot;</span>
                {": "}
                <span className="t-g">&quot;checkout.session.completed&quot;</span>
                {",\n  "}
                <span className="t-i">&quot;data&quot;</span>
                {": {\n    "}
                <span className="t-i">&quot;amount_total&quot;</span>
                {": "}
                <span className="t-w">4900</span>
                {",\n    "}
                <span className="t-i">&quot;currency&quot;</span>
                {": "}
                <span className="t-g">&quot;usd&quot;</span>
                {",\n    "}
                <span className="t-i">&quot;status&quot;</span>
                {": "}
                <span className="t-g">&quot;paid&quot;</span>
                {"\n  }\n}"}
              </code>
            </pre>
          </div>
        </div>

        <div className="hero-stage-foot">
          <span className="hero-stage-foot-url">
            {tab === "inspect"
              ? "tunl.online/inspect/frosty-pine"
              : "https://frosty-pine.tunl.online"}
          </span>
          <span className="hero-stage-foot-live">Online · TLS</span>
        </div>
      </div>
    </div>
  );
}

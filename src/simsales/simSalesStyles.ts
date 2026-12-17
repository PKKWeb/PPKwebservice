export const SIMSALES_PH_CSS = `
.simsales-ph-shell {
  --ph-canvas: #EEEFE9;
  --ph-surface: #FFFFFF;
  --ph-surface-raised: #F5F5F5;
  --ph-ink: #000000;
  --ph-body: #111111;
  --ph-muted: #374151;
  --ph-subtle: #65675E;
  --ph-primary: #CD8407;
  --ph-primary-hover: #EB9D2A;
  --ph-on-primary: #111111;
  --ph-hairline: #B17816;
  --ph-border: #D8D9D0;
  --ph-link: #F54E00;
  --ph-accent-purple: #B62AD9;
  --ph-accent-coral: #F35454;
  --ph-focus-ring: rgb(37, 99, 235);
  --ph-hero-gradient: linear-gradient(180deg, rgb(253, 238, 205), rgb(255, 254, 244));
  --ph-font-ui: 'Outfit', 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
  --ph-font-mono: 'Source Code Pro', 'JetBrains Mono', ui-monospace, monospace;
  font-family: var(--ph-font-ui);
  background-color: var(--ph-canvas);
  color: var(--ph-body);
  min-height: 100vh;
}

.simsales-ph-shell[data-theme="dark"] {
  --ph-canvas: #14100A;
  --ph-surface: #221E19;
  --ph-surface-raised: #2E2A25;
  --ph-ink: #FDFAF5;
  --ph-body: #FDFAF5;
  --ph-muted: #D6D2CA;
  --ph-subtle: #A4A19C;
  --ph-primary: #CD8407;
  --ph-primary-hover: #EB9D2A;
  --ph-on-primary: #0B0B0C;
  --ph-hairline: #B17816;
  --ph-border: #3A3631;
  --ph-link: #FB923C;
  --ph-hero-gradient: linear-gradient(180deg, #2A2218, #221E19);
}

.simsales-ph-shell .ph-heading-lg {
  font-family: var(--ph-font-ui);
  font-weight: 800;
  letter-spacing: -0.9px;
  line-height: 1.11;
  color: var(--ph-ink);
}

.simsales-ph-shell .ph-heading-md {
  font-family: var(--ph-font-ui);
  font-weight: 700;
  letter-spacing: -0.6px;
  line-height: 1.33;
  color: var(--ph-ink);
}

.simsales-ph-shell .ph-heading-sm {
  font-family: var(--ph-font-ui);
  font-weight: 600;
  letter-spacing: -0.45px;
  line-height: 1.45;
  color: var(--ph-ink);
}

.simsales-ph-shell .ph-mono {
  font-family: var(--ph-font-mono);
}

.simsales-ph-shell .ph-card {
  background-color: var(--ph-surface);
  border: 1px solid var(--ph-border);
  border-radius: 6px;
}

.simsales-ph-shell .ph-card-raised {
  background-color: var(--ph-surface-raised);
  border: 1px solid var(--ph-border);
  border-radius: 6px;
}

.simsales-ph-shell .ph-btn-primary {
  background-color: var(--ph-primary);
  color: var(--ph-on-primary);
  border: 1px solid var(--ph-hairline);
  border-radius: 8px;
  font-weight: 600;
  transition: background-color 150ms ease, transform 120ms ease;
}

.simsales-ph-shell .ph-btn-primary:hover:not(:disabled) {
  background-color: var(--ph-primary-hover);
}

.simsales-ph-shell .ph-btn-primary:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}

.simsales-ph-shell .ph-btn-secondary {
  background-color: var(--ph-surface);
  color: var(--ph-ink);
  border: 1px solid var(--ph-border);
  border-radius: 8px;
  font-weight: 500;
  transition: background-color 150ms ease, border-color 150ms ease;
}

.simsales-ph-shell .ph-btn-secondary:hover:not(:disabled) {
  background-color: var(--ph-surface-raised);
  border-color: var(--ph-hairline);
}

.simsales-ph-shell .ph-btn-secondary:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.simsales-ph-shell .ph-focusable:focus-visible,
.simsales-ph-shell button:focus-visible,
.simsales-ph-shell input:focus-visible,
.simsales-ph-shell select:focus-visible {
  outline: 2px solid var(--ph-focus-ring);
  outline-offset: 2px;
}
`;

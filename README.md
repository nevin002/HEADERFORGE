# HeaderForge

**Advanced HTTP Header Manipulation & Web Security Analysis Chrome Extension (Manifest V3)**

> **Disclaimer:** HeaderForge is intended for authorized security testing and educational purposes only. Use only on systems you own or have explicit permission to assess. HeaderForge is a lightweight browser-based HTTP header testing toolkit and is **not** a replacement for full intercepting proxies such as Burp Suite or OWASP ZAP.

---

## Overview

HeaderForge is a local-only, Manifest V3 Chrome Extension built in vanilla ES6+ JavaScript, HTML5, and CSS3 for web application penetration testers, bug bounty researchers, security engineers, SOC analysts, and web developers.

### Key Features

1. **Dashboard**: Real-time extension status, active tab/domain, active DNR rule count, saved profiles, monitored requests, security findings, quick actions, and live local activity log.
2. **HTTP Header Manager**: Create, edit, delete, enable/disable, bulk-toggle, and import/export custom HTTP request header rules (`set`, `append`, `remove`) backed by `chrome.declarativeNetRequest.updateDynamicRules()`. Includes RFC 7230 header name validation, CRLF injection prevention, rule conflict detection, and explicit rejection/explanation of browser-controlled headers.
3. **Testing Presets (Profiles A–E + Custom)**:
   - **Preset A**: Proxy Header Testing (`X-Forwarded-For`, `X-Real-IP`, `X-Forwarded-Host`, `X-Forwarded-Proto`, `Forwarded`)
   - **Preset B**: Host Header Testing (`X-Forwarded-Host`, `X-Host`, `X-Original-Host`)
   - **Preset C**: Client Metadata Testing (`X-Requested-With`, `X-Custom-Header`, `X-Testing-Mode`)
   - **Preset D**: Custom Authentication Header Testing (template without hardcoded secrets)
   - **Preset E**: Security Header Analysis (passive response header analysis; injects zero request headers)
   - Presets require explicit user activation and a target domain scope.
4. **Domain Rule Manager**: Strict domain-boundary matching (`example.com` never matches `notexample.com`), optional subdomain inclusion, profile assignment, and JSON import/export.
5. **Request Inspector**: Local HTTP metadata capture via `chrome.webRequest` (`onBeforeSendHeaders`, `onHeadersReceived`, `onCompleted`, `onErrorOccurred`) with search, domain/method/status filtering, metadata export, and default redaction of sensitive headers (`Authorization`, `Cookie`, tokens).
6. **Response Security Header Analyzer**: Context-aware analysis of 9 key security headers (`Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`, `Cross-Origin-Embedder-Policy`). Avoids false-positive Critical/High ratings for merely absent headers.
7. **Report Generator**: Export structured 7-section assessment reports in **HTML**, **JSON**, and **CSV** formats with sensitive-value redaction.
8. **Settings & Emergency Disable**: Dark/light theme, request retention limits, sensitive-header redaction toggle, full configuration backup/restore, factory reset, and a global **Emergency Disable All** button that immediately removes all dynamic rules.

---

## Architecture

```text
headerforge/
├── manifest.json               # Chrome Extension Manifest V3 configuration
├── background/
│   └── service-worker.js       # DNR reconciliation, webRequest capture, message router
├── popup/
│   ├── popup.html / .css / .js # Compact browser action popup
├── dashboard/
│   ├── dashboard.html / .css / .js # Main dashboard & sidebar navigation
├── pages/
│   ├── headers.html / .js      # HTTP Header Manager
│   ├── inspector.html / .js    # Request Inspector
│   ├── analyzer.html / .js     # Response Security Header Analyzer
│   ├── presets.html / .js      # Testing Presets
│   ├── domains.html / .js      # Domain Rule Manager
│   ├── reports.html / .js      # Report Generator
│   └── settings.html / .js     # Settings & About
├── scripts/
│   ├── validator.js            # Input, CRLF, restricted header, & import validation
│   ├── domain-matcher.js       # Strict domain-boundary matching & DNR condition builder
│   ├── rule-engine.js          # DNR dynamic rule compiler & reconciler
│   ├── header-manager.js       # Header rule validation & construction
│   ├── preset-manager.js       # Built-in Presets A-E & custom preset helpers
│   ├── request-monitor.js      # Request filtering & sensitive header redaction
│   ├── response-analyzer.js    # Context-aware security header analyzer
│   ├── report-generator.js     # HTML, JSON, CSV report generator
│   ├── storage-manager.js      # chrome.storage.local state & activity log
│   └── ui-common.js            # Shared sidebar, messaging, theme & download helpers
├── styles/
│   └── global.css              # Dark/light cybersecurity theme
├── assets/icons/               # Extension icons (16, 32, 48, 128)
└── tests/                      # Node.js unit test suite
```

---

## Installation (Chrome Developer Mode)

1. Clone or download this repository to your local machine (e.g., `e:\HEADERFORGE`).
2. Open Google Chrome and navigate to `chrome://extensions/`.
3. Enable **Developer mode** using the toggle in the top-right corner.
4. Click **Load unpacked** and select the `HEADERFORGE` directory.
5. Pin **HeaderForge** to your Chrome toolbar for quick access, or open the Side Panel / Full Dashboard.

---

## Usage Guide

### Adding Custom Headers
1. Open the **Header Manager** page from the sidebar.
2. Enter a valid RFC 7230 header name (e.g., `X-Custom-Header`), select an operation (`set`, `append`, `remove`), enter the value, and specify an explicit target domain (e.g., `localhost` or `example.com`).
3. Click **Add New Header**. HeaderForge validates the input, prevents CRLF injection, checks for conflicts, and updates `chrome.declarativeNetRequest` dynamic rules immediately.

### Creating & Activating Testing Profiles
1. Open **Testing Presets**.
2. Enter an explicit **Target Domain for Activation** (e.g., `localhost:3000`).
3. Click **Enable** on any built-in preset (A–E) or create/clone your own custom preset.

### Analyzing Response Headers & Generating Reports
1. Navigate to a target HTTP/HTTPS page (or enter an authorized URL in **Response Analyzer**).
2. Click **Analyze Active Tab** or **Analyze URL**.
3. Open **Reports**, review the 7-section preview, verify **Exclude sensitive header values** is checked, and export as **HTML**, **JSON**, or **CSV**.

---

## Running Automated Tests

HeaderForge includes a unit test suite built on Node.js's native test runner (`node --test`):

```bash
npm test
```

---

## Manifest V3 API & Security Limitations

- **Restricted Headers**: Chrome `declarativeNetRequest` prohibits modifying browser-controlled headers such as `Host`, `Content-Length`, `Transfer-Encoding`, `Connection`, `Keep-Alive`, `Upgrade`, and `Sec-Fetch-*` / `Sec-CH-*`. HeaderForge explicitly rejects these with an explanation.
- **No Unrestricted Body Capture**: Chrome Manifest V3 `webRequest` does not expose full request/response bodies to extensions.
- **Scope**: Browser-internal pages (`chrome://`, `chrome-extension://`), Service Worker internal fetches, and WebSocket frame payloads are outside HTTP header inspection scope.
- **Local-Only Storage**: All rules, logs, and request metadata remain strictly in `chrome.storage.local` and are never transmitted to any external server.

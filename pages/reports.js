import {
  applyTheme,
  downloadTextFile,
  initSidebar,
  sendMessage,
  showBanner
} from '../scripts/ui-common.js';
import {
  generateCsvReport,
  generateHtmlReport,
  generateJsonReport
} from '../scripts/report-generator.js';

const alertEl = document.getElementById('reports-alert');
const domainInput = document.getElementById('rep-domain');
const analysisSelect = document.getElementById('rep-analysis');
const excludeChk = document.getElementById('rep-exclude-sensitive');
const previewEl = document.getElementById('report-preview');

let currentState = null;

function buildInput() {
  const analyses = currentState?.analyses || [];
  const selectedIdx = analysisSelect.value === '' ? 0 : Number(analysisSelect.value);
  const analysis = analyses[selectedIdx] || null;
  const targetDomain = domainInput.value.trim() || analysis?.domain || currentState?.activeProfileDomain || 'N/A';

  const activePreset = (currentState?.presets || []).find((p) => p.id === currentState?.activeProfileId);
  const activeProfile = activePreset ? activePreset.name : 'None';

  const configuredHeaders = (currentState?.headers || []).filter(
    (h) => targetDomain === 'N/A' || h.domain.toLowerCase().includes(targetDomain.toLowerCase())
  );

  return {
    targetDomain,
    activeProfile,
    configuredHeaders,
    analysis,
    excludeSensitiveValues: excludeChk.checked
  };
}

function updatePreview() {
  previewEl.textContent = generateJsonReport(buildInput());
}

document.getElementById('export-html-btn').addEventListener('click', () => {
  const input = buildInput();
  const html = generateHtmlReport(input);
  downloadTextFile(`headerforge-report-${input.targetDomain}.html`, html, 'text/html');
  showBanner(alertEl, 'HTML assessment report exported.', 'success');
});

document.getElementById('export-json-btn').addEventListener('click', () => {
  const input = buildInput();
  const json = generateJsonReport(input);
  downloadTextFile(`headerforge-report-${input.targetDomain}.json`, json, 'application/json');
  showBanner(alertEl, 'JSON assessment report exported.', 'success');
});

document.getElementById('export-csv-btn').addEventListener('click', () => {
  const input = buildInput();
  const csv = generateCsvReport(input);
  downloadTextFile(`headerforge-report-${input.targetDomain}.csv`, csv, 'text/csv');
  showBanner(alertEl, 'CSV assessment report exported.', 'success');
});

[domainInput, analysisSelect, excludeChk].forEach((el) => el.addEventListener('change', updatePreview));

async function init() {
  initSidebar('reports', () => {
    showBanner(alertEl, 'Emergency Disable executed.', 'warning');
  });
  const res = await sendMessage('GET_STATE');
  if (res.ok) {
    currentState = res.state;
    applyTheme(currentState.settings?.theme);
    const analyses = currentState.analyses || [];
    if (analyses.length > 0) {
      const opts = analyses.map((a, idx) => {
        const opt = document.createElement('option');
        opt.value = String(idx);
        opt.textContent = `${a.domain} (${a.analyzedAt.slice(0, 19).replace('T', ' ')})`;
        return opt;
      });
      analysisSelect.replaceChildren(...opts);
      domainInput.value = analyses[0].domain || '';
    }
    updatePreview();
  }
}

init();

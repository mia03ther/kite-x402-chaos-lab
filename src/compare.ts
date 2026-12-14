import { redactUrl } from './redact.js';

export interface ReportComparison {
  regressions: string[];
  improvements: string[];
  unchanged: { passed: number; failed: number };
  /** Available on comparisons returned by compareReports. */
  stillFailing?: string[];
}

function readResults(report: unknown, label: string): { target: string; results: Map<string, boolean> } {
  if (
    !report || typeof report !== 'object' ||
    !('schemaVersion' in report) || report.schemaVersion !== 1 ||
    !('target' in report) || typeof report.target !== 'string' || !report.target ||
    !('results' in report) || !Array.isArray(report.results) || report.results.length === 0
  ) {
    throw new Error(`${label} must be a version 1 report with a target and at least one result`);
  }

  const results = new Map<string, boolean>();
  for (const result of report.results as unknown[]) {
    if (
      !result || typeof result !== 'object' ||
      !('id' in result) || typeof result.id !== 'string' || !result.id ||
      !('passed' in result) || typeof result.passed !== 'boolean'
    ) {
      throw new Error(`${label} contains an invalid scenario result`);
    }
    if (results.has(result.id)) throw new Error(`${label} contains duplicate scenario IDs`);
    results.set(result.id, result.passed);
  }
  const passed = [...results.values()].filter(Boolean).length;
  if (('passed' in report && report.passed !== passed)
    || ('failed' in report && report.failed !== results.size - passed)) {
    throw new Error(`${label} report totals do not match its scenario results`);
  }
  // Redaction also normalizes the URL, including the protocol of legacy targets.
  const target = URL.canParse(report.target) ? redactUrl(report.target) : '';
  if (!target.startsWith('http://') && !target.startsWith('https://')) {
    throw new Error(`${label} report target must be an HTTP or HTTPS URL`);
  }
  return { target, results };
}

function describeScenarioIds(ids: string[]): string {
  // Keep diagnostics compact and quote IDs so whitespace cannot add log lines.
  const preview = ids.slice(0, 10).map((id) => JSON.stringify(id.length > 80 ? `${id.slice(0, 80)}…` : id));
  const remaining = ids.length - preview.length;
  return remaining > 0 ? `${preview.join(', ')} (+${remaining} more)` : preview.join(', ');
}

/** Compare outcomes from saved reports without reading evidence or contacting the target. */
export function compareReports(
  baselineReport: unknown,
  currentReport: unknown,
): ReportComparison & { stillFailing: string[] } {
  return compareReportDetails(baselineReport, currentReport).comparison;
}

export function compareReportDetails(baselineReport: unknown, currentReport: unknown) {
  const baseline = readResults(baselineReport, 'Baseline');
  const current = readResults(currentReport, 'Current');
  if (baseline.target !== current.target) throw new Error('Reports must record the same target');

  const ids = [...baseline.results.keys()].sort();
  const missing = ids.filter((id) => !current.results.has(id));
  const extra = [...current.results.keys()].filter((id) => !baseline.results.has(id)).sort();
  if (missing.length > 0 || extra.length > 0) {
    const details = [];
    if (missing.length > 0) details.push(`Missing from current report: ${describeScenarioIds(missing)}`);
    if (extra.length > 0) details.push(`Only in current report: ${describeScenarioIds(extra)}`);
    throw new Error(['Reports must contain the same scenario IDs', ...details].join('. '));
  }

  const comparison: ReportComparison & { stillFailing: string[] } = {
    regressions: [], improvements: [], unchanged: { passed: 0, failed: 0 }, stillFailing: [],
  };
  const stillPassing: string[] = [];
  for (const id of ids) {
    const wasPassing = baseline.results.get(id);
    const isPassing = current.results.get(id);
    if (wasPassing && !isPassing) comparison.regressions.push(id);
    else if (!wasPassing && isPassing) comparison.improvements.push(id);
    else if (isPassing) stillPassing.push(id);
    else comparison.stillFailing.push(id);
  }
  comparison.unchanged.passed = stillPassing.length;
  comparison.unchanged.failed = comparison.stillFailing.length;
  return { comparison, stillPassing };
}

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
  return { target: report.target, results };
}

/** Compare outcomes from saved reports without reading evidence or contacting the target. */
export function compareReports(
  baselineReport: unknown,
  currentReport: unknown,
): ReportComparison & { stillFailing: string[] } {
  const baseline = readResults(baselineReport, 'Baseline');
  const current = readResults(currentReport, 'Current');
  if (baseline.target !== current.target) throw new Error('Reports must record the same target');

  const ids = [...baseline.results.keys()].sort();
  if (ids.length !== current.results.size || ids.some((id) => !current.results.has(id))) {
    throw new Error('Reports must contain the same scenario IDs');
  }

  const comparison: ReportComparison = { regressions: [], improvements: [], unchanged: { passed: 0, failed: 0 } };
  const stillFailing: string[] = [];
  for (const id of ids) {
    const wasPassing = baseline.results.get(id);
    const isPassing = current.results.get(id);
    if (wasPassing && !isPassing) comparison.regressions.push(id);
    else if (!wasPassing && isPassing) comparison.improvements.push(id);
    else if (isPassing) comparison.unchanged.passed++;
    else stillFailing.push(id);
  }
  comparison.unchanged.failed = stillFailing.length;
  return { ...comparison, stillFailing };
}

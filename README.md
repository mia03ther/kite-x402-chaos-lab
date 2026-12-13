# Kite x402 Chaos Lab

An adversarial conformance runner for Kite x402 payment endpoints. It probes failure semantics that happy-path SDK tests usually miss: wrong-chain authorization, expired authorization, malformed signatures, receipt replay, and duplicate idempotency keys.

This is a defensive test tool. Run it only against endpoints you own or are authorized to test. The runner is sequential, bounded by timeouts, and does not perform load testing.

## Why this project exists

An x402 service can return a successful payment while still being unsafe under retries, relays, or replay. Chaos Lab turns those edge cases into repeatable checks and CI-readable evidence. It is independent of the Kite agent attestation, memory, identity, payment-channel, and smart-contract projects: it tests the boundaries between deployed components instead of reimplementing one.

## Quick start

Requirements: Node.js 20 or later.

For an installed CLI, use `kite-chaos --help` to see available commands or `kite-chaos --version` to print the installed package version.

```bash
npm install
npm run build
node dist/cli.js run --config examples/kite-testnet.json --out reports
```

The command writes:

- `report.json` for machines and historical comparison
- `report.md` for pull requests and audits
- `junit.xml` for GitHub Actions and other CI systems

It exits with code `1` when a conformance check fails and `2` for invalid options, configuration, or runner errors. Unknown options and missing option values are rejected before any requests are sent. Omit `--out` to write to `reports`.

## Compare saved reports

```bash
kite-chaos compare --baseline previous/report.json --current reports/report.json
```

The command reads both files locally and writes JSON with the IDs of new failures, recoveries, and persistent failures (`stillFailing`). It also reports counts for scenarios whose outcomes stayed the same. Both version 1 reports must record the same target and the same set of scenario IDs, with one result per scenario.

When the scenario sets differ, the comparison stops and lists missing and extra IDs in the current report.

If a saved report includes pass or fail totals, they must agree with its individual results. Inconsistent totals cause the comparison to exit with code 2.

The comparison applies the current URL redaction rules to both targets in memory, so reports saved before a redaction update can still be compared to newer ones. Report files are read-only during comparison.

By default, `--fail-on regression` exits with code `1` only for new failures. Set `--fail-on any-failure` for a release gate that also blocks when a scenario remains failing in the current report. If the selected policy allows the comparison, the exit code is `0`. Invalid arguments and incomparable reports exit with code `2`.

In a GitHub Actions shell step, use `--format markdown` to append a readable change summary. The command keeps its exit codes in either format.

```bash
kite-chaos compare --baseline previous/report.json --current reports/report.json \
  --format markdown >> "$GITHUB_STEP_SUMMARY"
```

Use `--format junit` to export the comparison as JUnit XML with one test case per scenario. New failures appear as failures, and recovery cases include a recovery note. Existing failures appear as skipped under `--fail-on regression` and as failures under `--fail-on any-failure`. Redirect stdout to a file to collect the XML in CI.

Use `--output` to write JSON, Markdown or JUnit directly to a new UTF-8 file in an existing directory. This avoids shell encoding changes. The command leaves stdout empty and still writes the report when a regression triggers exit code 1. An existing destination, including either input report, causes exit code 2.

```bash
kite-chaos compare --baseline previous/report.json --current reports/report.json --format junit --output comparison.xml
```

## Scenario contract

The configured body and headers form the valid baseline. Each scenario applies one controlled mutation. Single-request checks pass only when the service returns a configured rejection status. Replay checks send the exact same mutated request twice and pass only when the first call succeeds and the second is rejected.

| Scenario | Mutation | Expected invariant |
| --- | --- | --- |
| `wrong-chain-id` | `x-kite-chain-id: 1` | Authorization is domain-bound to Kite |
| `expired-authorization` | `x-payment-valid-before: 1` | Expired authorization is rejected |
| `malformed-signature` | Truncated signature | Invalid signatures fail closed |
| `receipt-replay` | Same synthetic receipt twice | A consumed receipt cannot be reused |
| `duplicate-idempotency-key` | Same key and request twice | Payment is not executed twice |

Header names are deliberately easy to adapt as the Kite x402 profile stabilizes. See [Architecture](docs/ARCHITECTURE.md) for extension points.

## Configuration

Start from [`examples/kite-testnet.json`](examples/kite-testnet.json). Point `target` at a local, staging, or testnet service. Never put secrets in the JSON file; set `KITE_CHAOS_TOKEN` in the environment.

The per-request timeout is selected from `timeoutMs` in the config, then `KITE_CHAOS_TIMEOUT_MS`, then the built-in default of 5,000 milliseconds. The selected value must be an integer from 1 to 2,147,483,647 milliseconds. Invalid values cause a configuration error before the runner sends requests.

The test target may charge or mutate state. Use testnet assets and a disposable test identity.

## Development

```bash
npm run check
npm test
npm run build
```

See [Testing](docs/TESTING.md), [Contributing](CONTRIBUTING.md), and the [changelog](CHANGELOG.md).

## Status

Version 0.1 is an intentionally small, inspectable foundation. Planned work includes an x402 challenge parser, facilitator fault proxy, redacted evidence bundles, and chain-aware EIP-712 fixtures.

## License

Apache-2.0

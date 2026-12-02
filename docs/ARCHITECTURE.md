# Architecture

Chaos Lab separates intent, transport, evaluation, and reporting so protocol changes do not require a rewrite.

1. `config.ts` validates the untrusted JSON boundary before any request is sent.
2. `scenarios.ts` derives a request from a common baseline and applies one mutation.
3. `runner.ts` executes attempts sequentially through an injectable transport and evaluates observable invariants.
4. `reporters.ts` converts one stable report model to Markdown and JUnit.
5. `cli.ts` handles files, exit codes, and operator-facing output.

The injectable transport keeps tests deterministic and will allow a future fault proxy to simulate facilitator timeouts and 5xx responses without teaching scenarios about sockets.

## Safety boundaries

- No concurrency or unbounded retry loops.
- Every request has an abort timeout.
- The default Fetch transport rejects HTTP redirects and records the failed attempt. Configure the final endpoint URL directly.
- Common credentials, tokens, and signatures are redacted before response evidence is truncated to 2,000 characters.
- JSON string values under recognized sensitive keys are redacted in full, including values containing escaped quotes and backslashes.
- The target URL stored in reports omits fragments and masks credentials, including OAuth token and client-secret query parameters.
- The CLI never reads secrets from the config file by convention; authentication comes from the environment.
- Only HTTP and HTTPS targets are accepted.

## Adding a scenario

Add the identifier to `ScenarioKind`, define its mutation and attempt count in `definitions`, implement its invariant in `evaluate`, and add a deterministic transport test. A scenario must describe one failure mode and produce a falsifiable pass condition.

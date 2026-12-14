# Testing

`npm test` runs unit tests with V8 coverage. The suite uses an injected transport: it does not contact a live chain or service.

`npm run check` performs strict TypeScript validation, including unchecked-index and exact-optional-property checks. `npm run build` compiles the distributable CLI and declarations.

After building, run `npm run test:package` to verify the npm archive includes the compiled CLI, library, example configuration, and linked documentation. The check installs the archive offline in a temporary directory, imports the public library, and runs the installed CLI against local report fixtures. A regular `npm pack` also builds the package before creating the archive.

The JUnit reporter replaces characters forbidden by XML 1.0 with the Unicode replacement character. It preserves tabs and line breaks in failure messages through character references so CI parsers can read them back.

In GitHub Markdown reports, multiline findings stay in one table cell. Line breaks are displayed inside the cell, and characters such as pipes, backticks, and angle brackets are displayed literally.

Scenario names in offline comparisons are an exception. JUnit and Markdown display XML-forbidden characters in these names as `\uXXXX` and double literal backslashes. This keeps the control character U+0001 (shown as `\u0001`) distinct from the literal text `\u0001` (shown as `\\u0001`). JSON retains the original IDs.

Configuration and comparison commands accept UTF-8 JSON files with an optional leading byte-order mark. Syntax errors identify the input without quoting its contents.

Omit `scenarios` to run the defaults. An explicit empty list is invalid and the CLI exits with code `2` before sending any requests, so CI cannot report a passing run with zero checks.

Each scenario ID may appear only once in a run. Repeated IDs are rejected before sending requests so every generated report can be used for offline comparisons.

The CLI creates and checks the output directory before running any scenarios. Existing report destinations must be writable regular files. A path conflict, such as a directory named `report.json` or a report path that points to the input config, exits with code `2` before any requests are sent.

The CLI also rejects existing report destinations that resolve to the same file, such as hard links between `report.json` and `report.md`.

For an authorized integration environment:

1. copy `examples/kite-testnet.json`;
2. change `target` and baseline fields for the service;
3. use testnet assets and disposable credentials;
4. run the CLI and retain the three generated reports;
5. inspect failed checks before enabling the command as a CI gate.

Do not run replay checks against production payment endpoints without explicit authorization and an understood settlement cost.

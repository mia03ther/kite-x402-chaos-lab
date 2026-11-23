# Testing

`npm test` runs unit tests with V8 coverage. The suite uses an injected transport: it does not contact a live chain or service.

`npm run check` performs strict TypeScript validation, including unchecked-index and exact-optional-property checks. `npm run build` compiles the distributable CLI and declarations.

For an authorized integration environment:

1. copy `examples/kite-testnet.json`;
2. change `target` and baseline fields for the service;
3. use testnet assets and disposable credentials;
4. run the CLI and retain the three generated reports;
5. inspect failed checks before enabling the command as a CI gate.

Do not run replay checks against production payment endpoints without explicit authorization and an understood settlement cost.

# Contributing

Open an issue before implementing a new wire-format assumption. Kite x402 integrations can differ, and the project should document profiles rather than hide incompatibilities.

Create a focused branch, add tests for both pass and fail behavior, and run:

```bash
npm run check
npm test
npm run build
```

Do not commit credentials, production receipts, wallet material, or unredacted response bodies. Security findings should be reported privately to the affected service before a public fixture is added.

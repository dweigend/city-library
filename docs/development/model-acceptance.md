# Selected-model acceptance and baseline reports

For each port, identify the mechanism carried over from NetLogo. Compare it with the original under a relevant setup and report the settings, observed results and intentional differences. Use the smallest check that exercises that mechanism. Record a blocked comparison as pending. Compare stochastic models through relevant invariants unless the same random stream is part of the contract.

## Selection and evidence

The current [selection guide](../../models/catalog/selection/selection.md) explains the fixed 200-model scope. Its JSON and CSV source manifests remain under `models/catalog/selection`; `browser-catalog.json` supplies the pinned browser inventory. The immutable selection Markdown is retained under `models/catalog/selection/recorded`; `SHA256SUMS` stays under `models/catalog/selection`, with [location metadata](../../models/catalog/record-paths.json) resolving original checksum paths. Membership, rationale, tags, source paths and order remain unchanged. Topic groups do not set implementation order; audited dependencies do. The 350 unselected rows remain in `inventory.json` with outside-current-scope status.

`progress.json` records work backed by evidence. Update only the milestones the work supports. Preserve existing links and run `bun models/catalog/progress.ts verify` and `report` when changing the progress data.

## Scientific sources

Preserve the existing hash-protected research and source records. Follow their recorded provenance migration process when correcting them. Add a verified source when it supports an open scientific claim. Note access limits. The [scientific source dossier](../scientific-sources.md) links sources to implemented mechanisms and local simplifications.

## Port report

Record the canonical model path, source revision and notices, mechanism checked, result and any blocker. Exercise affected target controls in a real browser. Include screenshots in the final package or milestone report only for visible changes.

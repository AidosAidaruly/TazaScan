# TAZA-13.2 development collection and batch import

Collection prepares unsigned source drafts. It does not assign an assessment, evidence span, human signature, or dataset split. An authorized operator decides whether a capture belongs in development, checks provenance and exposure, and approves a provisional family for each selected record. Keep capture JSON, decisions, bundles, source assets, and workspaces in access-controlled folders outside Git. Use a separately authorized development workspace. The historical private pilot and independent holdout are outside this workflow.

## Sources and limitations

- The Open Food Facts adapter uses v3 barcode reads and the documented v2 structured search. Search requires a country, category or brand filter. Country and category take taxonomy tags such as `en:kazakhstan` and `en:breakfast-cereals`, and brand takes a slug. Country is checked against returned database tags. The optional language filter keeps records declaring EN, RU or KK as their primary source language. The filter does not verify the language of the text or market availability. Full-text search and allergen-based filtering are outside this workflow. [Product API](https://openfoodfacts.github.io/documentation/docs/Product-Opener/v3/products/get-api-v3-product-code/) · [Search API](https://openfoodfacts.github.io/documentation/docs/Product-Opener/v2/search/get-search/)
- Each instance spaces requests at least 6.5 seconds apart and uses an eight-second request deadline. A search is capped at five pages of at most 20 products each. Transient server errors and 429 responses have at most two retries. The client honors Retry-After and stops if asked to wait more than 30 seconds. Supply a contact URL or email in the User-Agent. The official published limits are 15 product reads and 10 searches per minute per IP. Run one collector at a time and account for other traffic on the same IP. [Open Food Facts rate limits](https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/#rate-limits)
- Open Food Facts identifies the database as ODbL and individual database contents as DbCL. Captures record contributor attribution, rights basis, product URL, API request URL, and retrieval date. They remain pending for redistribution review. This adapter requests no images. The service's image licensing and potential packaging rights are separate. [Open Food Facts licensing guide](https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/tutorials/license-be-on-the-legal-side/)
- Manual intake accepts an operator-prepared manufacturer page disclosure, physical-package transcription, or other approved source. There is no scraper or image uploader. Capture the original disclosure, including punctuation and line breaks, and record what was actually visible. Preserve separate original warning and allergen statements as capture metadata if they are separate from the disclosure field. A database entry or page is insufficient to verify a physical package. The pipeline treats missing warning coverage as unknown.

## Capture and prepare

The following real-source commands are for a separately authorized acquisition after implementation review. Create the output directory in advance and check its permissions. Each command writes a new file and refuses to overwrite an existing file. Set the user agent to approved contact information.

```powershell
$data = Join-Path $env:LOCALAPPDATA 'TazaScanResearch\approved-collection'
$cli = 'docs/diploma/allergen-dataset/collection/cli.mjs'

# Replace the example barcode and contact with approved values.
node $cli off --authorize-development --barcode 0000000000017 --user-agent 'TazaScanResearch/1.0 (https://example.invalid)' --output (Join-Path $data 'lookup.json')
node $cli off --authorize-development --country en:kazakhstan --category en:breakfast-cereals --language ru --pages 2 --page-size 12 --user-agent 'TazaScanResearch/1.0 (https://example.invalid)' --output (Join-Path $data 'search.json')
node $cli manual --authorize-development --input (Join-Path $data 'manual-input.json') --output (Join-Path $data 'manual-captures.json')
node $cli screen --authorize-development --input (Join-Path $data 'search.json')
node $cli prepare --authorize-development --input (Join-Path $data 'search.json') --plan (Join-Path $data 'plan.json') --output (Join-Path $data 'batch.json')
```

For manual intake, use an object with `classification: "development_only"`, `partition: "development"`, `authorization: "owner_confirmed_development_only"`, and a `captures` array. Each capture needs a `kind` of `manufacturer`, `physical_label`, or `other_approved`, a stable `locator`, `retrieved_at` in ISO date or UTC timestamp form, verbatim `original_text`, and `rights` containing `status` and `basis` plus attribution where required. Manufacturer pages need a URL. Optional fields include `barcode`, `product_id`, `name`, `brand`, `manufacturer`, `category`, `market`, `package_variant`, `language`, `source_revision`, `original_allergen_statement`, `original_precautionary_statement`, and `machine_translation`. The last three are retained in the raw capture and do not become ground truth. Use `ingredient_coverage` and `warning_coverage` of complete, partial or unknown only as supported by the capture. Use `source_conflict: true` and retain any `alternate_original` for a conflicting source. A machine translation cannot serve as the original.

The capture file retains the returned product fields or complete manual object. Drafts from Open Food Facts require its original ingredient field. Localized fields stay in capture metadata even when the original is missing. The digest covers the captured object in canonical JSON form, including the exact stored ingredient string. Comparison keys use separate normalization and never rewrite the disclosure. Extra capture metadata remains in the private bundle and the imported source notes. The existing record export omits private source notes, so retain the authorized capture and bundle separately for provenance.

Review the authorized capture file privately in its original order. A plan uses `dataset_version`, an optional `targets` object, and a `decisions` array. Each decision specifies one-based `index`, a manually chosen provisional `family_id`, `exposure_status` of `screened_no_known_exposure` or `development_exposed`, and a boolean `confirm_review_flags`. Confirming review flags allows a draft with explicitly retained uncertainty. It does not clear missing rights, provenance, invalid GTIN metadata, or absent text. When approved, pass `--exposure <file.json>` containing only relevant in-scope entries in the existing exposure schema. The tracked register is loaded automatically. Batch import also checks the authorized workspace's existing exposure register. Keep any newly exposed relationships in the private exposure workflow before evaluation or splitting.

Barcode, same-source locator or URL, and exact or normalized disclosure matches flag potential duplicate captures, including across sources. Retain one verified capture per duplicate set for this importer. For changed formulations or confirmed different products with identical text, resolve grouping and eligibility explicitly outside the automated path. Normalized brand and name can flag likely variants. They are hints and never assign or merge families. The workspace also checks known identities against saved drafts and signed records, and blocks any batch conflict rather than overwriting a source or record.

Targets are planning minima such as `{"language":{"en":15,"ru":15,"kk":12,"mul":8},"source":{"physical_label":30},"quality":{"manual_review":10},"distinct":{"brands":20,"manufacturers":15,"categories":8,"familyHints":40}}`. The aggregate reports gaps against candidates, including incomplete or rejected captures. Counts do not establish final family membership or review completion. Sample several categories and manufacturers, seek original Kazakh and mixed-language packs, and retain a deliberate challenge stratum with incomplete disclosures, warnings and ambiguous ingredients. Use family review and signed human annotation before counting the 50 pilot families. Preserve the approximately 216/54/90 family-disjoint targets for the later development, validation and independent test partitions. Open Food Facts coverage, language metadata and structured filters can bias acquisition. These candidates cannot establish representativeness for Kazakhstan.

## Synthetic demonstration and dry-run

Run from the repository root. This example makes no external API request. It creates new working files and an empty test workspace under the temporary directory.

```powershell
$demo = Join-Path $env:TEMP ('tazascan-collection-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $demo | Out-Null
$workspace = Join-Path $demo 'workspace'
New-Item -ItemType Directory -Path $workspace | Out-Null
$base = 'docs/diploma/allergen-dataset'
$captures = Join-Path $demo 'captures.json'
$batch = Join-Path $demo 'batch.json'
node "$base/collection/cli.mjs" mock-off --authorize-development --input "$base/fixtures/collection-mock.json" --country en:kazakhstan --output "$captures"
node "$base/collection/cli.mjs" prepare --authorize-development --input "$captures" --plan "$base/fixtures/collection-plan.json" --output "$batch"
node "$base/tool/server.mjs" --workspace "$workspace" --dataset-version 0.0.0 --port 4315 --development-import synthetic_demo
```

Open `http://127.0.0.1:4315`. Under **Import development drafts**, select the generated batch and choose **Preview import**. Verify that the preview shows two drafts and two sources, with no saved records yet. Choose **Import drafts** and confirm. The Russian and Kazakh draft forms retain exact original text and unknown warning coverage. The synthetic workspace cannot export these records as research data.

For a scriptable dry-run from another terminal against that synthetic server, set the absolute batch path and run:

```powershell
$origin = 'http://127.0.0.1:4315'
$state = Invoke-RestMethod "$origin/api/workspace"
$body = @{ action = 'preview-import'; revision = $state.revision; batch = (Get-Content -Raw -Encoding utf8 -LiteralPath $batch | ConvertFrom-Json -AsHashtable) }
Invoke-RestMethod "$origin/api/action" -Method Post -Headers @{ Origin = $origin } -ContentType 'application/json' -Body (ConvertTo-Json -InputObject $body -Depth 100 -Compress)
```

For a real, independently authorized development workspace, use the [workspace readiness checks](PILOT-INVENTORY.md) before starting the same tool with `--development-import development_only` and the workspace's real dataset version. The staged batch format is `tazascan-collection-batch-v1`. It contains the authorization, classification, development partition, dataset version and one capture, digest, decision, unsigned schema-v1 record and source per entry. The server re-derives the drafts from captures before validation. Batch files must fit the server's 2 MiB request limit. A preview leaves the stored workspace unchanged. Applying requires the latest server-issued preview token, the same batch and revision, and explicit confirmation. A preview in another tab invalidates the previous token. Conflict or failed persistence leaves the current snapshot intact. Repeating an unchanged batch after a fresh preview is a no-op. Imports are unavailable during active blind review.

# Safe development benchmark export

This workflow prepares private **development evaluation** inputs from the existing annotation export. It applies the dataset validator, review eligibility, family selection and exact-evidence checks before invoking the benchmark parser on each shard. It creates neither independent test data nor a certification of human authorship. Export counts describe data coverage, not detector accuracy.

## Authorize the input

Use a new, access-controlled directory outside Git, the protected historical pilot, and every holdout. The exporter never searches for records. Use the tool's **Export validated JSONL** from a separately approved development workspace. It exports completed records, so draft exclusion counts apply only when drafts are present in an explicitly prepared input. Retain the unmodified human records in the authorized annotation export. Supply these three files in the input directory:

| File | Contents |
| --- | --- |
| `records.jsonl` | Existing research-schema records from a single dataset version, with `split` null or `development`. The authorization declares the development partition even when source records are unassigned. |
| `source-manifest.jsonl` | Existing linked capture rows, including original-representation provenance, capture date, rights basis and any required source URL. |
| `exposure-register.jsonl` | Verified, relevant private exposure entries for the authorized scope, including annotation assistance. Include the annotation tool's assistance export and any separately verified in-scope exposure entries. Use an empty file only after checking that no private entries apply. The tracked exposure register is consulted separately. |

The owner verifies scope, source rights, exposure and AI-assistance declarations before authorizing files by SHA-256. A matching unresolved exposure or a direct assistance marker without its verified event blocks export. A known assistance event with a missing record marker is also an error. Matching family exposures route otherwise unassisted relatives to the assisted cohort. Keep private data under its source permissions. On Windows, confirm directory ACLs before use. On Unix, use private directories and files. The exporter requires ordinary input files and rejects Git paths, the protected pilot, and output collisions.

From the repository root, prepare `$inputDir` with the three approved files. Then create the authorization beside them. Set the dataset ID and version to the approved project's values. Remove `assisted` from `cohorts` if that separately identified cohort has no approval.

```powershell
$dataset = 'docs/diploma/allergen-dataset'
$loader = './backend/api/node_modules/tsx/dist/loader.mjs'
$inputDir = Join-Path $env:LOCALAPPDATA 'TazaScanResearch\approved-development-input'
$outputDir = Join-Path $env:LOCALAPPDATA 'TazaScanResearch\approved-benchmark-export-01'
$auth = Join-Path $inputDir 'authorization.json'
$hashes = @{}
foreach ($file in 'records.jsonl','source-manifest.jsonl','exposure-register.jsonl') {
  $hashes[$file] = (Get-FileHash -LiteralPath (Join-Path $inputDir $file) -Algorithm SHA256 -ErrorAction Stop).Hash.ToLowerInvariant()
}
$plan = @{
  schema_version = 'tazascan-benchmark-authorization-v1'
  classification = 'development_only'
  partition = 'development'
  authorization = 'owner_confirmed_development_only'
  dataset_id = 'approved-development-01'
  dataset_version = '0.1.0'
  exposure_review = 'verified'
  ai_assistance_review = 'verified_markers_and_register'
  cohorts = @('unassisted','assisted')
  selections = @()
  input_hashes = $hashes
}
if (Test-Path -LiteralPath $auth) { throw 'Choose a new authorization file path.' }
New-Item -ItemType File -Path $auth -Value ($plan | ConvertTo-Json -Depth 10) -ErrorAction Stop | Out-Null
node --import $loader "$dataset/scripts/benchmark-export.mjs" --authorization "$auth" --input-dir "$inputDir" --preview
node --import $loader "$dataset/scripts/benchmark-export.mjs" --authorization "$auth" --input-dir "$inputDir" --output "$outputDir"
```

For each family with more than one eligible record, add a reviewed entry to the plan's `selections`, for example `@{ family_id = 'approved-family-id'; sample_id = 'approved-sample-id' }` before writing the plan. Choose a record using the approved sampling procedure and the authorized workspace. The exporter never chooses a family member from record order, names or brands. The validator catches duplicate IDs and cross-family product, barcode, source and normalized disclosure conflicts. Alternate records within a declared family are counted as exclusions after selection. No validation or test assignment is created.

## Eligibility and mapping

- Completed, validator-clean records with a fully explicit 15-cell matrix and at least one assessable cell can enter a requested cohort. Unsigned drafts, first-pass-only records, sparse reviewed matrices, unsupported reviewed languages and wholly masked records are reported separately. Structural, evidence, provenance and exposure failures block the package. The export keeps same-annotator second passes distinct from independent review, and stores pass kinds without reviewer pseudonyms.
- The execution payload uses `multilingual-development-input-v1`. Older shards remain readable. New assisted shards use `assistance_exposed_reviewed_development` and cannot be relabeled as the unassisted classification without a matching parser error. Synthetic version `0.0.0` produces only `synthetic_smoke` shards with unreviewed synthetic parser status, even when a fictional workflow exercised human-review states.
- The original fields and ordered ingredient array are copied verbatim. `present` and explicit, supported `absent_in_text` enter the mask. `uncertain` and `not_assessable` remain masked. A negative needs completeness for its statement in both the reviewed quality and primary source manifest. A conflicting disclosure cannot support negative cells. A validated positive can still supply evidence on a partial or conflicting disclosure. The reviewed language controls reporting, while detector language handling uses its own existing input policy.
- Accepted positive findings become exact mention occurrences with the validated qualifier if present. The research schema stores evidence spans together and has no mention-to-qualifier links. The execution contract can carry one qualifier per occurrence. An accepted finding with several qualifiers blocks export with `ambiguous_qualifier_mapping`, including when several qualifiers belong to one mention. Treating those spans as alternatives, arbitrarily choosing one, or pairing them by order changes the annotation. Repeated warning phrases and nested or multi-entry precautionary disclosures can be overrepresented among rejected cases. Track these diagnostics before selecting a development set so that complex warnings do not disappear from the evaluation sample. Grouped findings, evidence roles, representation-only findings, absence claims and uncertain spans remain in the private provenance sidecar. Free-text annotation and uncertainty notes remain in the original annotation export. Ambiguous findings retain their own endpoint. The existing primary typed metric uses direct and precautionary cells. The manifest reports all three statement masks and the primary typed denominator.
- Shards carry original source quality. Current fusion snapshots accept `complete`, `partial` or `unknown`; source `missing` is preserved in the shard and private sidecar and reaches the runtime as `unknown`. Other coverage values and the conflict state reach the unchanged research policies. The production baseline receives the same input shape it used before and continues to select its own representation. Some disclosures that parse can still be unsupported by individual methods.

## Package and future benchmark use

- Consume a directory only when `manifest.json` is present and all listed file hashes match. The exporter creates a new directory exclusively and publishes the manifest atomically after writing the shards and sidecars. A stopped run may leave an incomplete directory without a manifest. Use a new destination on retry.
- Shards contain up to 80 records, sorted by declared family within each cohort. Each selected family appears exactly once across the full package. Input and output hashes identify the exact bytes. The manifest records counts, distributions, cohort coverage and review selection policy. Reordering equivalent JSONL rows changes the raw input and authorization hashes and leaves shard bytes, exposure IDs and private sidecars unchanged. The package contains no runtime timestamps or random run identifiers.
- Keep `provenance.jsonl`, `existing-exposure.jsonl` and `benchmark-exposure.jsonl` private. Together they carry relevant source and assistance provenance. The benchmark exposure register uses the existing identity and label keys, so it includes original disclosure text for future duplicate screening. Before later independent evaluation, merge both private exposure sidecars into the approved exposure workflow, deduplicating exposure IDs without dropping links. The existing tracked register stays separate and is loaded by the validator.
- Diagnostics, representation and context experiments accept a shard through `--development-input`. The comparative CLI accepts the same flag and evaluates that shard in place of its default frozen input while historical replay stays pinned to the original fixtures. Controlled fusion accepts `--reviewed-development` for a reviewed shard and requires `--allow-assisted-development` for an assisted shard. Keep cohorts and synthetic runs separate. Run all comparison arms on the same shards and masks. Sum TP, FP and FN for the same method and endpoint across shards, then recompute precision, recall and F1. Averaging per-shard F1 gives a different statistic. Track unavailable outcomes separately.

Before a future run, verify the file bytes, for example:

```powershell
$manifest = Get-Content -Raw -LiteralPath (Join-Path $outputDir 'manifest.json') | ConvertFrom-Json
if ($manifest.schema_version -ne 'tazascan-development-benchmark-export-v1') { throw 'Unknown benchmark manifest version.' }
foreach ($property in $manifest.outputs.PSObject.Properties) {
  if ($property.Name -notmatch '^(?:(?:assisted|unassisted)-[0-9]{3,}\.json|(?:provenance|existing-exposure|benchmark-exposure)\.jsonl)$') {
    throw 'Unexpected package filename.'
  }
  $file = Get-Item -LiteralPath (Join-Path $outputDir $property.Name) -ErrorAction Stop
  if ($file.PSIsContainer -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Expected an ordinary file.' }
  $actual = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($actual -ne $property.Value.sha256) { throw "Package hash mismatch for $($property.Name)" }
}
```

## Synthetic demonstration

From the repository root, run the following in an isolated temporary location. Omit `--large` for the six-record case. The larger example includes 85 fictional input records and exercises the 80-record boundary. It makes no external calls and runs no inference.

```powershell
$dataset = 'docs/diploma/allergen-dataset'
$loader = './backend/api/node_modules/tsx/dist/loader.mjs'
$demo = Join-Path $env:TEMP ('tazascan-benchmark-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $demo | Out-Null
$inputs = Join-Path $demo 'inputs'
$outputs = Join-Path $demo 'outputs'
node "$dataset/fixtures/benchmark-demo.mjs" "$inputs" --large
$auth = Join-Path $inputs 'authorization.json'
node --import $loader "$dataset/scripts/benchmark-export.mjs" --authorization "$auth" --input-dir "$inputs" --preview
node --import $loader "$dataset/scripts/benchmark-export.mjs" --authorization "$auth" --input-dir "$inputs" --output "$outputs"
```

The fictional examples include Russian, Kazakh and mixed disclosures, a designated assistance example, an unsigned and a first-pass record, unknown warnings, a repeated occurrence, an uncertain cell, cross-entry array evidence and a selected family alternate. Tests also exercise malformed provenance, invalid evidence, exposure conflicts, unauthorized partitions, and output collisions. Tooling checks declared rights, identities and review consistency. Source rights, reviewer independence and undisclosed prior exposure still depend on operator and supervisor review.

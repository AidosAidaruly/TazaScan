# Safe pilot inventory and workspace readiness

TAZA-13.1 reports aggregates from a development-only bundle prepared separately by the authorized owner. The existing validator supplies structural, provenance and evidence diagnostics. The report contains counts and validation codes. It omits record identifiers, names, ingredient text, reviewer identities, URLs, evidence, and input paths. This procedure does not establish current counts for the protected pilot.

## Prepare the input

1. Confirm rights, development provenance, and who is authorized to use the data. Produce a new JSON file outside Git using only approved development records. Exclude validation and independent test data **before** creating the bundle. Never use the blocked snapshot, its backup, a renamed copy, or an entire mixed dataset.
2. Take completed record objects from a confirmed development-only export and draft objects from individual previews in the authorized annotation tool. Include their linked source entries and any verified, relevant private exposure rows you may use. Screen against both the public and private exposure registers and check related families before attesting.
3. Use the following shape. The inner record is the existing v1 record object. Its split can be null for an unassigned pilot record or development for an assigned development record. In both cases the wrapper must explicitly declare the development partition.

```text
{
  "schema_version": "tazascan-development-inventory-v1",
  "classification": "development_only",
  "authorization": "owner_confirmed_development_only",
  "records": [
    {
      "partition": "development",
      "exposure_status": "screened_no_known_exposure",
      "ai_assistance": "none",
      "record": <existing v1 record object>
    }
  ],
  "sources": [<linked source manifest rows>],
  "exposure": [<verified in-scope exposure register rows>]
}
```

Use `development_exposed` for a known development exposure and `assisted` for AI-assisted annotation. AI assistance requires the development-exposed declaration. Do not include unknown or unresolved exposure cases. The tool checks for contradictions using the existing validator's identity matching against the tracked and supplied exposure entries. Human screening still has to establish which records and relatives were exposed. An approved AI-assisted example remains excluded from independent gold and agreement calculations. Use the separate `synthetic_demo` classification only for examples.

The operator's attestation is a prerequisite, not proof of authorization, separation, review identity, or exposure completeness. The utility cannot identify deliberately misdeclared data or discover every related product. Keep the bundle outside Git in an approved access-controlled directory. Review whether aggregate counts are appropriate to share, particularly for small groups.

## Generate the inventory

From the repository root with Node.js 24 and existing backend dependencies:

```powershell
$example = (Resolve-Path 'docs/diploma/allergen-dataset/fixtures/inventory-demo.json').Path
node docs/diploma/allergen-dataset/scripts/inventory.mjs --authorized-development-input "$example"

# After preparing and approving this separate bundle:
$approvedInventory = Join-Path $env:LOCALAPPDATA 'TazaScanResearch\approved-inputs\pilot-development.json'
node docs/diploma/allergen-dataset/scripts/inventory.mjs --authorized-development-input "$approvedInventory"
```

The input must be an absolute path to an ordinary single-link JSON file of at most 16 MiB. The protected `TAZA-13-pilot` directory and its children are excluded. Mixed or prohibited partition metadata and incompatible exposure declarations reject the whole input. In-scope validation problems produce an aggregate report and exit 1. Rejected inputs exit 1 without a report. A valid empty bundle reports zero records and a remaining target of 50.

Primary source types, original language hints, and reviewed languages are reported separately. Missing provenance includes absent or invalid capture links and missing URLs for manufacturer or Open Food Facts captures. Incomplete warning coverage includes unknown or missing coverage at record or linked-capture level. Validation issue totals count diagnostics, so one record can contribute more than one. Unassessed draft cells are counted separately from those failures.

Reviewed and adjudicated development records count as human-reviewed only when the review metadata, all 15 assessments, and source provenance validate and AI assistance is absent. The adjudicated status also has its own count. For pilot progress, credit at most one reviewed record per family with at least one scorable direct or precautionary assessment. A shared identity across declared families withholds those groups from pilot progress until resolved. Multiple entries in one family are reported as potential duplicates and never inflate the target count. Synthetic examples contribute zero reviewed pilot families.

## Resume an authorized development workspace

Confirm that the annotation directory itself is development-only before opening it. Keep it and its backups outside Git under approved ACLs. The following procedure is for a separately authorized workspace. It does not clear the existing private pilot lock.

```powershell
$pilot = Join-Path $env:LOCALAPPDATA 'TazaScanResearch\confirmed-development-pilot'
$backup = Join-Path $env:LOCALAPPDATA ('TazaScanResearch\pilot-backup-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))

# Stop the known annotation process before backing up. Check any listener on the intended port.
Get-NetTCPConnection -LocalPort 4314 -State Listen -ErrorAction SilentlyContinue
Get-Acl -LiteralPath $pilot
New-Item -ItemType Directory -Path $backup -ErrorAction Stop
Get-Acl -LiteralPath $backup
# Continue only after confirming that both ACLs are appropriate for the data.
foreach ($name in 'workspace.jsonl', 'workspace.previous.jsonl', 'exposure-register.jsonl') {
    $path = Join-Path $pilot $name
    if (Test-Path -LiteralPath $path -PathType Leaf) {
        Copy-Item -LiteralPath $path -Destination $backup -ErrorAction Stop
        if ((Get-FileHash -LiteralPath $path).Hash -ne (Get-FileHash -LiteralPath (Join-Path $backup $name)).Hash) {
            throw 'Backup verification failed.'
        }
    }
}

$lock = Join-Path $pilot 'workspace.lock'
if (Test-Path -LiteralPath $lock -PathType Leaf) {
    $recordedPid = (Get-Content -LiteralPath $lock -Raw).Trim()
    if ($recordedPid -notmatch '^[1-9]\d{0,8}$') { throw 'Lock PID cannot be verified. Stop and investigate.' }
    Get-Process -Id ([int]$recordedPid) -ErrorAction SilentlyContinue
}
```

If port 4314 has a listener, identify its owner before changing ports or stopping an authorized service. An empty port does not prove that the workspace lock is stale. Verify that the recorded PID is stopped, the workspace is unused, and the backup is readable. Recheck immediately before recovery. Only then may the authorized operator remove that stale lock with `Remove-Item -LiteralPath $lock`. If the PID is active, belongs to a reused process, or ownership is uncertain, leave the lock in place and investigate. Keep malformed snapshots and their backups for manual recovery.

```powershell
node docs/diploma/allergen-dataset/tool/server.mjs --workspace "$pilot" --port 4314
# Optional alternative with the separately authorized inventory:
node docs/diploma/allergen-dataset/tool/server.mjs --workspace "$pilot" --port 4314 --authorized-development-input "$approvedInventory"
```

Open `http://127.0.0.1:4314`. The optional panel shows the separate bundle's point-in-time report. Workspace edits cannot update those counts. Regenerate the bundle and restart for a fresh report. The server withholds the report during active blind review. Close any tabs showing earlier results before reviewing. Record editing, signing, and exports still use the existing workflow.

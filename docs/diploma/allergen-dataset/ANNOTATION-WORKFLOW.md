# Development annotation workflow

The local workspace keeps source captures, human passes and development assistance separate. It checks exact text, evidence offsets, provenance, and assessment consistency. The annotator decides meaning, category, statement type, source completeness and source conflict. The [annotation guidelines](annotation-guidelines.md) and [evaluation methodology](../allergen-evaluation-methodology.md) still apply.

## Start a workspace

Use Node.js 24 and the existing backend development dependencies. Follow the [pilot inventory readiness checks](PILOT-INVENTORY.md) for access, backups, port availability and workspace locks. Assisted annotation requires a separately approved development workspace outside Git and a record imported through the [approved collection workflow](COLLECTION-IMPORT.md). Keep the historical pilot and independent data outside this workflow. Confirm that you are allowed to process the disclosure before sharing it with an assistant. The tool sends no product data to an external service.

From the repository root, use the following command after replacing the example path and dataset version with the approved values. Start with batch import enabled if you need to load the collection drafts.

```powershell
$base = 'docs/diploma/allergen-dataset'
$workspace = Join-Path $env:LOCALAPPDATA 'TazaScanResearch\approved-annotation-development'
node "$base/tool/server.mjs" --workspace "$workspace" --dataset-version 0.1.0 --port 4315 --development-import development_only --development-assistance development_only
```

Open `http://127.0.0.1:4315`. Omit `--development-assistance` for ordinary unassisted annotation. Keep the workspace's stored classification and dataset version when restarting. The authorization flags declare scope and the tool checks that declaration. The owner remains responsible for the actual partition, reviewer access and source rights.

## Annotate efficiently

1. Filter records by review phase or language and use **Previous**, **Next**, **Alt+↑** or **Alt+↓**. Shortcuts work outside text fields. The list shows saved progress and the editor shows remaining cells. Language uses the stored hint until a human reviews it.
2. Expand **Linked source provenance and warning metadata**. Check ingredient and warning completeness separately. Captured notes and Open Food Facts allergen or trace tags can provide provenance context. Attach evidence only from the linked original text, including any warning transcribed into an original representation.
3. Assess the five categories independently across direct, precautionary and ambiguous statements. Select individual cells, choose a state and click **Apply to selected cells** to set multiple explicit decisions. For absence in text, the required disclosures must be complete and there must be no unresolved source conflict. Unknown warning coverage blocks precautionary and ambiguous negatives. Existing accepted findings need individual review before their cells can be changed.
4. For a finding, select its exact substring in **Events and original evidence**, choose the role, and attach it to the event. Use **Show mention in original** or **Show qualifier in original** to jump to the stored occurrence. A repeated phrase at a different location has different offsets. Positions are zero-based UTF-16 with an exclusive end. The selector maps displayed line breaks back to the original CRLF and requires whole grapheme boundaries, including combining marks and surrogate pairs.
5. Save an unsigned draft, then **Validate and preview**. Resolve the listed diagnostics and finish the remaining assessments before explicitly signing with the reviewer pseudonym and date. On a revision conflict the tool keeps unsaved edits and requires you to reload deliberately before submitting again.

## Proposal bundle and individual review

With assistance explicitly enabled, open an unsigned imported draft and expand **Proposal bundle identity**. Copy the three values from the saved capture. The SHA-256 covers canonical JSON containing the exact persisted ingredient representations, product and group identity, source linkage, and linked capture data. An edit to a bound identity, source revision or disclosure invalidates the bundle. Obtain a new bundle from the current saved capture. Stay within the approved development partition and keep proposal files and copies outside Git.

The following is a format example. Replace the identity and hash placeholders with the values from the tool, and use the exact text and offsets for that capture.

```json
{
  "schema_version": "tazascan-development-proposals-v1",
  "classification": "development_only",
  "authorization": "owner_confirmed_development_only",
  "partition": "development",
  "record_id": "record-from-tool",
  "source_id": "source-from-tool",
  "disclosure_hash": "<64 lowercase hex characters from the tool>",
  "origin": "ai_assistant",
  "method": "authorized-assistant",
  "method_version": "1.0.0",
  "proposals": [
    {
      "id": "item-1",
      "category_id": "milk",
      "statement": "direct",
      "assessment": "present",
      "evidence": [{"field": "ingredientsTextOriginal", "start": 0, "end": 4, "quote": "Milk", "role": "mention"}],
      "notes": "Check the exact term and statement scope."
    }
  ]
}
```

Import one JSON file under 2 MiB for one record and primary capture. The bundle can contain up to 30 individually identified proposals. Evidence may reference the primary source's original representation, including an ingredient array with the original zero-based `index`. Each span needs start, end, role and verbatim quote. A positive needs a mention, and a precautionary positive also needs a qualifier. Exact quotations and schema validation establish structural support only. A real person decides whether the quote supports the proposed category and scope.

1. **Import proposals** stores the bundle without displaying any suggestions. **View proposals** asks for confirmation and records exposure before the text is sent to the browser.
2. Use **Show proposed mention** or **Show proposed qualifier** to inspect the original location. Accept or reject each item individually. For a correction, choose **Edit proposal**, adjust category, statement or assessment, remove an incorrect span and select the replacement in the original to attach it. Choose **Accept correction** to save that explicit decision. The server verifies the saved identity and the corrected evidence again.
3. **Close proposal view** to add missed findings or change existing human decisions. Review the completed matrix and explicitly sign through the regular workflow. Rejected suggestions and plain proposal notes stay outside ground truth. A proposal cannot overwrite a conflicting human cell or mutate an already signed pass.

## Exposure and independent review

- The first view of an imported bundle records development exposure for the record and its declared family, even when proposals are rejected. The local snapshot preserves the exposure separately from human signatures, including record, source, family, method and version, the disclosure and bundle hashes, and the view timestamp. Replacing a stale bundle retains earlier exposure events. Edits retain previously exposed identity links. Only the active bundle and its individual decisions are available to inspect.
- Human review and adjudication can improve an assisted development record. They do not restore independent gold eligibility or unassisted pilot credit. A same-annotator second pass is an intra-annotator check. The workspace blocks an independent pass on an assistance-exposed record or family. Exclude assisted and exposed families from independent gold and agreement calculations.
- Close the proposal view before starting any blind pass. The workspace permits only one active proposal view, keeps that lock across restarts, and withholds proposals, stored source notes and other records during a blind pass. Close the view explicitly before closing the browser. To recover an orphaned view, close every browser tab for the workspace, stop the server normally, and restart with the same authorized startup command plus `--confirm-all-proposal-tabs-closed`. Remove this recovery flag for subsequent starts. Recovery preserves recorded exposure. The tool cannot erase material already seen, copied or captured outside the interface.
- For authorized private development exports, retain the assistance markers in `records.jsonl` and the accompanying assistance `exposure-register.jsonl`. Combine these events with any existing in-scope private exposure entries before passing the register to dataset validation with `--exposure` or preparing the separately authorized inventory bundle. Declare `ai_assistance: "assisted"` on directly assisted records and `exposure_status: "development_exposed"` on affected records and families. Relative records can be unassisted themselves while still being development-exposed. The inventory withholds their family from unassisted pilot eligibility. The validator rejects assistance-exposed families assigned to validation or test. These checks rely on preserved identity, markers and register entries. They cannot authenticate human review, identify every undisclosed exposure or recover a stripped sidecar.
- The export omits proposal content and raw capture notes. It is a private working-data export. Rights, family grouping and final research release still require separate review. Synthetic workspaces cannot export research data.

## Try the synthetic workflow

Run this from the repository root to create two invented Russian and Kazakh product drafts in an isolated temporary directory. All commands operate locally.

```powershell
$base = 'docs/diploma/allergen-dataset'
$demo = Join-Path $env:TEMP ('tazascan-annotation-' + [guid]::NewGuid().ToString('N'))
$workspace = Join-Path $demo 'workspace'
New-Item -ItemType Directory -Path $demo, $workspace | Out-Null
$batch = Join-Path $demo 'batch.json'
node --input-type=module -e "import { writeFileSync } from 'node:fs'; import { syntheticWorkflowBatch } from './docs/diploma/allergen-dataset/fixtures/annotation-workflow.mjs'; writeFileSync(process.argv[1], JSON.stringify(syntheticWorkflowBatch()), { flag: 'wx' });" "$batch"
node "$base/tool/server.mjs" --workspace "$workspace" --dataset-version 0.0.0 --port 4315 --development-import synthetic_demo --development-assistance synthetic_demo
```

Open `http://127.0.0.1:4315`. Preview and import `batch.json` through **Import development drafts**. In a second PowerShell terminal from the repository root, set `$demo` to the same directory and run the following command. It obtains the current identities through the local API and writes the two synthetic demonstration proposal files.

```powershell
$origin = 'http://127.0.0.1:4315'
@'
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { syntheticProposals, syntheticWorkflowBatch } from './docs/diploma/allergen-dataset/fixtures/annotation-workflow.mjs';
const [origin, folder] = process.argv.slice(2);
for (const [index, entry] of syntheticWorkflowBatch().entries.entries()) {
  const response = await fetch(origin + '/api/record?id=' + encodeURIComponent(entry.record.sample_id));
  if (!response.ok) throw Error('Open the authorized synthetic workspace and import the batch first.');
  const record = await response.json();
  if (!record.proposalContext) throw Error('Expected an unsigned synthetic draft with assistance enabled.');
  const bundle = syntheticProposals('synthetic_demo', record.proposalContext, index);
  writeFileSync(join(folder, 'proposals-' + (index + 1) + '.json'), JSON.stringify(bundle), { flag: 'wx' });
}
'@ | node --input-type=module - "$origin" "$demo"
```

In each draft, accept the repeated milk occurrence, reject the deliberately incorrect egg proposal, and correct the third proposal to soy under precautionary. Replace its span with the original soy mention and warning qualifier. Close the view, assess the remaining cells manually, validate, and explicitly sign. Start a same-annotator blind pass to confirm that prior findings and proposal controls are absent. The test suite also exercises private export and family eligibility using fabricated data in a disposable workspace.

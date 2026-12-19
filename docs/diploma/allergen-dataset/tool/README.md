# TazaScan local annotation tool

The tool supports manual allergen annotation under the [v1.0.0 guidelines](../annotation-guidelines.md). It runs locally with Node.js 24 and the existing backend development dependencies. The dataset validator uses the Draft 7 Ajv package already supplied by the backend lint toolchain. The browser needs no packages, account, database, or external service.

## Start on Windows

From the repository root in PowerShell, start a synthetic workspace and open `http://127.0.0.1:4313`. Keep the terminal open. Stop with `Ctrl+C`.

```powershell
node docs/diploma/allergen-dataset/tool/server.mjs --demo
```

The server prints its workspace path. Pass the same path with `--demo --workspace "<absolute-path>"` to resume it. Set `--port 4314` if port `4313` is occupied. Always open the exact printed `127.0.0.1` URL. The eight built-in examples are read-only and marked illustrative. Make a separate draft to practice source entry and review. Synthetic exports remain `example-only` and fail working and release validation.

After pilot approval, use an existing directory with Windows permissions restricted to the approved user. The command below uses a private location under your Windows profile. Create the directory first and check its **Security** properties. Use the dataset version agreed for the pilot. On later starts, omit `--dataset-version` or supply the same value.

```powershell
$researchWorkspace = Join-Path $env:LOCALAPPDATA 'TazaScanResearch\TAZA-13-pilot'
New-Item -ItemType Directory -Path $researchWorkspace -Force
node docs/diploma/allergen-dataset/tool/server.mjs --workspace "$researchWorkspace" --dataset-version 0.1.0
```

On Windows the tool relies on the directory's inherited access controls. On POSIX systems it checks for a directory with owner-only permissions and creates private files. Choose a local directory with short, stable paths. Tool-managed files are an unencrypted local copy of annotation data. Do not use a shared, synced, or repository directory. The tool binds only to IPv4 loopback and has no separate local-user authentication. Run it on a workstation reserved for the authorized annotator and stop it when done.

## Annotate the first approved product

1. Choose a package and source approved by the supervisor. Check that the ingredient and warning panels are visible. Save any raw material and acquisition records in approved private storage. Use the exposure policy before a sample is shown in a demo or used for development. [Research workspace and exposure instructions](../README.md)
2. In **Sources**, choose **New source**. Enter a stable capture ID, source type, locator, capture date, revision, representation, language, and separate ingredient and warning completeness. Use market, package variant, barcode, and URL if available. Record the provenance and any private notes. Rights start as `pending` for research. Record permission or restriction in **Basis** and a real attribution before marking a capture redistributable. Never paste generated translations, credentials, nonpublic signed URLs, personal names, or unnecessary personal information.
3. Create one capture for each original representation. If the panel is unavailable, set the capture to **No ingredient text** with origin `unavailable`. For `ingredientsTextRu`, choose `source_provided` and confirm that the Russian text was independently supplied by the source. Use the primary original text for a Russian original label. The tool checks the declared origin for the Russian fallback. The annotator verifies the provenance of every field.
4. In **Records**, choose **New record**. Assign a stable sample ID and an optional private product name. Enter a barcode or product ID if available, set a provisional group ID and stratum, and choose the primary source. A record's split remains `null`. Enable the available representations, paste verbatim text, link each one to its matching capture, and set the language. Array entries keep their original order and zero-based indexes, including blanks. A missing scalar is `null`, and an unavailable array is empty.
5. Set the human-reviewed language, quality, ingredient and warning completeness, and source conflict. Use the 15 cells to assess each category and statement independently. Choose `present`, `absent_in_text`, `uncertain`, or `not_assessable` based on the original disclosure. Leave unfinished cells **Unassessed**. An unassessed cell is omitted in the saved draft and blocks signing. `absent_in_text` describes the supplied disclosure and requires adequate coverage. It cannot establish product safety.
6. Add a finding, absence claim, or uncertainty. Findings may be `accepted` or `representation_only`. Select the intended event, choose a representation and array index if applicable, highlight the exact phrase in the original-text box, choose an evidence role, and click **Attach selected text**. Select the original qualifier and the mention separately for a precautionary finding. Use a separate event for another representation. Record uncertainty and rationale where relevant.
7. Click **Save draft** before navigating away. Use search or **Previous** and **Next** to resume records. Click **Validate and preview** to see any diagnostic and the schema-compatible record when valid. The preview reflects the current form. Validation alone does not save changes or mark a record reviewed. When each cell and its evidence are ready, enter the actual reviewer pseudonym, such as `ann-01`, and date, then choose **Sign first pass**.

### Evidence selection and edits

Offsets are zero-based UTF-16 code units with a start-inclusive, end-exclusive range. The browser selection is mapped back to the raw string, including CRLF or CR as delivered by the paste event. A quotation is always obtained from the original slice. Selecting the second of two identical terms keeps the second term's offsets. The selector rejects split surrogate pairs, incomplete graphemes, and empty selections. Browser typing uses LF for new line breaks. Compare the pasted text to the capture, because the clipboard or upstream source may already have changed the text before the browser receives it.

Editing a scalar or an array entry discards evidence selected from the changed string. Changing a capture link, or removing or disabling array entries, invalidates the affected representation's evidence. Reattach affected evidence before signing. After the first signature, capture content, group identity, and links freeze. Create another stable source and sample ID for a changed capture revision.

### Blind review and reconciliation

Close other tabs showing previous decisions. After the interval and ordering agreed for the pilot, open a signed record and choose **Start blind review**. Select **Second pass** with the first annotator's pseudonym or **Independent pass** with a different actual reviewer's pseudonym. The blind editor keeps the captured inputs and starts with blank assessments and notes. Saving a blind draft does not reveal the first pass. Exports and private source-note editing are unavailable during an active blind pass.

Enter the actual completion date and choose **Save blind decisions** when the pass is complete. The preserved first and follow-up snapshots then become visible under **Saved pass snapshots**. For substantive differences, edit the adjudication draft, describe the decision, and sign it with an actual reviewer and date. The draft is withheld from export until adjudication. Matching passes are read-only and can be exported as reviewed, or reopened through **Start adjudication**. A second pass by the same person measures intra-annotator consistency. Review history is a private audit record. This tool does not compute agreement.

## Validate, export, and back up

The optional authorized development inventory panel displays an aggregate-only report from a separately prepared development bundle. It is disabled by default and unavailable during blind review. [Inventory authorization, commands, and stale-lock procedure](../PILOT-INVENTORY.md)

- **Saved draft** indicates local persistence. A **structurally valid** preview verifies schema, source linkage, evidence, and assessment consistency, with cross-record groups checked against signed records outside a blind pass. **Reviewed** and **adjudicated** describe recorded human actions. **Check release eligibility** uses the release validator for the current record and linked sources. Unassigned splits, incomplete review, and restricted or pending rights block release. The validator verifies declared metadata and consistency, not annotation correctness or legal clearance.
- **Export validated JSONL** writes a private `export-<id>` directory under the configured workspace. It contains `records.jsonl` and a `source-manifest.jsonl` with only linked captures. Unfinished drafts and records awaiting reconciliation are excluded. A signed first pass can be exported for controlled work with status `annotated`. This action never publishes records. Keep any restricted exports in approved storage. Product names, source notes, and full pass snapshots remain in the private workspace; schema-defined annotation notes are included in exported records.
- `workspace.jsonl` is the canonical private snapshot. Its rows store the workspace revision, source entries, and separate draft, signed-record, and pass-history copies. The wrapper format is private and versioned. Use the schema-compatible export for evaluation tooling. Copy `workspace.jsonl` and `workspace.previous.jsonl` after stopping the server. Include your optional private `exposure-register.jsonl`, approved assets, and any exports you need. Keep backups outside Git under the same access and licensing rules. Use the schema's `definitions.exposure` for the optional fixed-name exposure sidecar. It is checked alongside the repository exposure register in research mode.
- Saves use a flushed temporary file and atomic rename, preserve one preceding snapshot, and reject stale tab revisions and duplicate IDs. If a save fails, keep the editor open while resolving the error. A save conflict leaves the form intact. Choose **Reload latest** to load the saved version after confirming that you want to discard unsaved edits. Write conflicts use a workspace-wide revision, so changes to other records can also require a reload. If a snapshot cannot be read, stop the server, copy both snapshots to approved backup storage, and inspect them offline. Restore `workspace.previous.jsonl` as `workspace.jsonl` only after choosing the recovery point. Losing the current snapshot can lose the latest revision. For a stale `workspace.lock`, verify that the recorded PID is stopped before removing only that lock file.

## Scope and remaining research decisions

The workspace is for manual, local, single-user annotation. It does not coordinate simultaneous independent reviewers, shuffle review order, certify licenses, verify linguistic judgments, or detect undeclared translations. It supports one follow-up pass per record, either a second pass by the same person or an independent pass, with optional adjudication. It formats the five pilot categories only. There are no model predictions, automatic ingredient labeling, product imports, public releases, published splits, or experimental results. Confirm source and redistribution rules, provisional grouping and pilot version, review interval and order, independent reviewer availability, and Kazakh terminology with the supervisor before collecting real records. [Evaluation methodology](../../allergen-evaluation-methodology.md)

## Verification commands

```powershell
node --test docs/diploma/allergen-dataset/tool/tool.test.mjs docs/diploma/allergen-dataset/scripts/validate.test.mjs
node backend/api/node_modules/eslint/bin/eslint.js --no-config-lookup --global 'process,console,URL,TextDecoder,structuredClone,document,window,fetch,Intl,WebSocket,AbortSignal,setTimeout,clearTimeout' --rule 'no-unused-vars:error' --rule 'no-undef:error' --rule 'eqeqeq:error' --rule 'no-unreachable:error' docs/diploma/allergen-dataset/tool/*.mjs
node backend/api/node_modules/eslint/bin/eslint.js --no-config-lookup --rule 'eol-last:error' --rule 'no-trailing-spaces:error' --rule 'no-tabs:error' --rule 'no-multiple-empty-lines:error' docs/diploma/allergen-dataset/tool/*.mjs
```

Run the browser regression suite with a local Chrome installation. The tests open headless Chrome with a temporary profile and use separate synthetic workspaces. Set `TAZASCAN_CHROME` to your Chrome executable path.

```powershell
$env:TAZASCAN_CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
node --test docs/diploma/allergen-dataset/tool/editor.browser.test.mjs
```

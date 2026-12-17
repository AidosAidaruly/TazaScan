# TAZA-16 Stage 10.4.2d · Controlled evidence fusion

## Historical attribution before the new experiment

The unmodified Stage 10.4.2c code reproduced the 45 historical fixture decisions, all 16 aggregate and paired results, and the ordered embedding batch identities. Four earlier reports replayed 45 rows each.

The historical fusion policy computed a reference-only projection but used its native result and supported semantic additions to build the hybrid projection. On the nested whey isolate fixture, `en-02`, the existing exact relationship independently recovered direct milk while preserving the native ambiguous whey occurrence. No semantic profile proposed the corresponding milk occurrence on this fixture. In the combined fully localized arm, the relevant milk anchors failed both margin gates. The discrepancy is a semantic selection limitation combined with a policy that omits verified reference findings from the projection when no proposal is accepted.

The union-to-fusion gaps also include the whole phrases `steamed wheat`, `oats`, an OCR-mixed-script Russian milk word, and a Kazakh dairy phrase. The current registry supplies no equivalent verified whole-phrase match for those occurrences. Generic Russian groats do not identify a source cereal. The coconut milk proposals conflict with plant origin. The mixed fixture's egg and soy proposals have exact ingredient matches but overlap unresolved native statement ambiguity. These reasons describe why each path withheld a proposal. A positive fixture label does not supply independent relationship or scope evidence.

## Protocol declared before evaluating the new policy

Cross the four Stage 10.4.2c input views with the original English, localized category, localized confounder, and fully localized prototype profiles. Run all 16 configurations uniformly. Each configuration uses the same ordered candidate and prototype runs as Stage 10.4.2c. Both fusion policies receive the same checked raw output. Arm A is rules-v2. Arm B adds the existing deterministic reference scan. Arm C is the unrestricted rules plus NLP union. Arm D is historical evidence fusion. Arm E preserves the independently verified deterministic projection and can attach grounded semantic provenance. Raw NLP is reported as a diagnostic. There is no arm F because no equivalent independently supported new relationship verification was established for these cases.

Arm E retains the complete historical result, including native evidence groups and any raw NLP output returned to the orchestrator. Its projected occurrences start from Arm B. A semantic link can be attached only if the historical policy independently supported it and the projected occurrence matches an existing deterministic occurrence by exact source mention, category, scope, qualifier, and relationship ID. The proposal evidence and the required qualifier must round-trip to the original source. Ambiguous, rejected, unsupported, conflicting or fabricated proposals cannot supply a typed result. Distinct occurrences and original evidence are preserved, with typed-cell metrics deduplicated later. A semantic link records either support for native evidence or an NLP cue that retrieved an already independently verifiable relationship. Approval of a link does not create a typed cell.

Semantic abstention, unsupported inputs and failures retain the deterministic projection when the historical reference path verified it. Availability and the reason are reported separately so a deterministic result after an NLP failure cannot count as successful hybrid inference. Invalid or unavailable native evidence blocks projection. Explicit cancellation blocks both the controlled projection and its attribution, including late asynchronous responses. The historical result remains available as diagnostics. Optional phrase ranking uses the historical rules and has no independent authority over a relationship or statement scope.

Keep all original thresholds, descriptions, context settings, artifacts, fixtures, registry and fusion control intact. The separate authored adversarial cases have empty scoring masks. No human-reviewed examples were supplied for this stage. Optional reviewed development inputs must use the existing contract and be provided explicitly outside the independent holdout.

## Occurrence and cell attribution

The machine-readable `rows[].gaps` contains 122 cell comparisons and 147 occurrence records across the 16 configurations. Each includes the independently selected representation and input fingerprint, source slices, nearby native occurrences, candidate IDs, ranking scores and margins, exact relationship lookup and original qualifiers. Multiple records can describe one cell. An unassessed cell carries no positive or negative evaluation label.

| Fixture | Missed typed cell in historical fusion | Observed cause |
| --- | --- | --- |
| `en-02` | Direct milk, deterministic reference | Raw NLP abstained in every configuration. The exact `whey protein isolate` reference stayed available and the ambiguous native `whey` mention remained separate. |
| `en-03`, `ru-03` | Direct milk from union | Plant source conflicts on English and Russian coconut wording. These were masked negatives in configurations where the raw model proposed them. |
| `ru-03` | Direct gluten cereals from union | `крупа` supplied no named source cereal. This was a masked negative. |
| `en-06` | Direct gluten cereals from union | `steamed wheat` was a masked positive. The registry matches whole leaves and lacked that exact phrase, including when the proposal anchor was just `wheat`. |
| `ru-08` | Direct milk from union | The masked positive anchor `мoлоко` includes a Latin “o”. Exact source reconstruction succeeded, but whole-leaf positive support was missing. |
| `kk-02` | Direct milk from union | The Kazakh milk and whey anchors passed ranking in some profiles. The registry lacked equivalent whole-leaf evidence. |
| `mix-01` | Direct egg and precautionary soy from union | The matching identity references did not resolve the native ambiguous statement classifications. |
| `en-09` | Direct gluten cereals from union | Oats lacked exact registry support in this occurrence. This cell was unassessed. |
| `en-11`, `kk-11` | Direct milk visible in the deterministic projection | Source restrictions made semantic input unsupported. The independent projection retained native evidence. These cells were unassessed and added no scored positives. |

These gaps did not require a change to evidence matching or source scope. A correct raw prediction can be a useful retrieval lead while still lacking evidence sufficient for a typed result. The traces distinguish missing registry coverage, source contradiction, native ambiguity and unsupported semantic input. They also retain the observed secondary score-gate failures for abstentions without assigning a hidden numerical cause.

## Controlled results

All 16 configurations used 45 fixtures, 506 assessed cells and 34 typed positives. The fixture SHA-256 is `b5f3bf4177f6ab2771a3b1e37d2ff7ec27b22598e8eba0fcd8ff7e70f94a7b57`. Precision and recall below are for direct and precautionary typed cells. Ambiguous findings are evaluated separately.

| Arm across all profiles | TP | FP | FN | Precision % | Recall % | F1 % |
| --- | --- | --- | --- | --- | --- | --- |
| A · rules-v2 | 24 | 0 | 10 | 100.0 | 70.6 | 82.8 |
| B · rules plus references | 25 | 0 | 9 | 100.0 | 73.5 | 84.7 |
| D · historical fusion | 24 | 0 | 10 | 100.0 | 70.6 | 82.8 |
| E · controlled fusion | 25 | 0 | 9 | 100.0 | 73.5 | 84.7 |

The first configuration letter is the context. The second is the prototype profile, in historical A–D order. Counts are TP/FP/FN. Complete precision, recall, masked coverage, scope counts, category breakdowns, language breakdowns, exact evidence and paired differences are in the machine-readable report.

| Configuration | Raw NLP counts | Raw F1 % | C · union counts | Union F1 % | Raw abstentions |
| --- | --- | --- | --- | --- | --- |
| AA | 10/1/24 | 44.4 | 27/1/7 | 87.1 | 29 |
| AB | 19/3/15 | 67.9 | 28/3/6 | 86.2 | 20 |
| AC | 13/1/21 | 54.2 | 28/1/6 | 88.9 | 27 |
| AD | 19/1/15 | 70.4 | 29/1/5 | 90.6 | 22 |
| BA | 11/0/23 | 48.9 | 27/0/7 | 88.5 | 29 |
| BB | 20/0/14 | 74.1 | 28/0/6 | 90.3 | 21 |
| BC | 13/0/21 | 55.3 | 27/0/7 | 88.5 | 28 |
| BD | 19/0/15 | 71.7 | 29/0/5 | 92.1 | 23 |
| CA | 10/0/24 | 45.5 | 27/0/7 | 88.5 | 30 |
| CB | 20/1/14 | 72.7 | 28/1/6 | 88.9 | 20 |
| CC | 13/0/21 | 55.3 | 27/0/7 | 88.5 | 28 |
| CD | 21/0/13 | 76.4 | 29/0/5 | 92.1 | 21 |
| DA | 11/0/23 | 48.9 | 27/0/7 | 88.5 | 29 |
| DB | 20/1/14 | 72.7 | 28/1/6 | 88.9 | 20 |
| DC | 14/0/20 | 58.3 | 28/0/6 | 90.3 | 27 |
| DD | 20/0/14 | 74.1 | 29/0/5 | 92.1 | 22 |

Arm E recovered one scored direct milk cell relative to A and D in each configuration, with zero lost cells and zero added or removed typed false positives. It recovered **zero unique correct typed cells beyond B**, and never lost a B cell. The 92 grounded semantic links count the same occurrences across repeated fixture/profile runs. Deduplicating across configurations leaves six distinct source occurrences already supported by native evidence. Four or five fixtures had links per profile. No scored fixture had a semantic retrieval link on a reference-only occurrence. A separate model-free case with potassium caseinate exercised that path. It retrieves the pre-existing, independently verifiable relation, so contribution to typed recovery remains deterministic.

Each arm evaluated all 506 assessed cells with zero missing assessed cells. Raw and union outcomes left six zero-mask fixtures unavailable, three with insufficient input and three unsupported. A, B and E retained the applicable deterministic outcomes for the unsupported inputs. There were no actual inference failures in the scored run. When the model-free harness injected failure or timeout, the deterministic projection remained available and the raw phase reported failure.

Arm E recovered 26/37 exact expected findings across all profiles. All 50 emitted mention and qualifier slices per profile were valid. The direct endpoint was 16/0/8 and the precautionary endpoint 9/0/1. The separate ambiguous endpoint was 3/8/0 and retained the native ambiguous findings. The direct/precautionary F1 scores by language were English 88.9%, Russian 90.0%, Kazakh 88.9% and mixed 0.0%. The mixed group had three positive typed cells and no accepted typed result. The absence of typed false positives on these masks does not establish safety or accuracy on independent data.

## Separate adversarial checks

The 11 unassessed synthetic inputs were run under all 16 configurations. In the combined fully localized view the coconut and plant substitute cases created no direct dairy finding from the substitute. The plant replacement case retained a native ambiguous milk mention. On the nested whey case, the controlled projection retained both the ambiguous native mention and independently supported direct milk after model abstention. Soy-lecithin mentions remained separate from unspecified lecithin. A generic Russian protein did not inherit a neighboring egg warning. The damaged Kazakh milk token remained unrecovered while the separate soy warning was retained. The mixed input kept the unresolved soy and egg statements ambiguous. Conflicting source fields blocked semantic use and reference additions, while native milk evidence remained available. Model-free tests separately verified fabricated spans, borrowed qualifiers, negative scope, operational failure, cancellation and late responses.

## Reproduction and next evidence needed

Run from `backend/api` using the previously provisioned runtime and model. The first command reproduces historical Stage 10.4.2c for the phase A checkpoint. The second runs the controlled policies on the shared native outputs, replays the four saved historical reports, and checks their replacement-free baseline decisions and pinned batch identities. Use new output names under the local temporary directory.

```powershell
$tazaTemp = $env:TEMP
$tazaArtifacts = Join-Path $tazaTemp 'TazaScan-TAZA-15-e5-761b726'
$tazaRuntime = Join-Path $tazaTemp 'TazaScan-TAZA-15-e5-runtime'
$tazaCheckpoint = Join-Path $tazaTemp 'TazaScan-TAZA-16-fusion-phase-a.json'
$tazaOutput = Join-Path $tazaTemp 'TazaScan-TAZA-16-controlled-fusion.json'
node --import tsx research/allergen-nlp/contexts/cli.ts --artifact-dir $tazaArtifacts --runtime-dir $tazaRuntime --history-dir $tazaRuntime --comparative-report (Join-Path $tazaTemp 'TazaScan-TAZA-16-comparative.json') --diagnostic-report (Join-Path $tazaTemp 'TazaScan-TAZA-16-multilingual-diagnostics.json') --representation-report (Join-Path $tazaTemp 'TazaScan-TAZA-16-representations.json') --output $tazaCheckpoint
node --import tsx research/allergen-nlp/hybrid/controlled-cli.ts --artifact-dir $tazaArtifacts --runtime-dir $tazaRuntime --history-dir $tazaRuntime --context-checkpoint $tazaCheckpoint --output $tazaOutput
```

The second command emits `controlled-evidence-fusion-v2-comparison-v1` with complete native and accepted raw records, policy and configuration hashes, snapshot identities and metadata, checkpoint parity, manifests, metrics and attribution. Artifact checks matched all three pinned E5 files. All 111 batch repetitions, anchor and localized prototype hashes, and all 16 historical fixture decision sets matched. Four saved historical reports replayed 45 rows each.

To evaluate separately supplied reviewed development data, append `--reviewed-development $approvedDevelopmentFile`. The current entry point validates the existing schema, provenance, exposed development status, exact evidence, assessment masks and one sample per declared family. It cannot authenticate a reviewer's work. No reviewed file was supplied. Russian and Kazakh prototype text remains AI-assisted and unreviewed. Terminology review and genuinely reviewed development data are required for a final policy decision. [Terminology checklist](../contexts/TERMINOLOGY-REVIEW.md)

A final pre-commit check added an explicit match between the supported proposal's whole-leaf span and the deterministic reference anchor and qualifier. A model-free regression rejects a reused reference ID with an anchor borrowed from another occurrence of the same ingredient. The complete native experiment reproduced the same metrics, gaps, and attribution counts. Its report SHA-256 is `96b4ee8d43ad6b414877c1b7d280ad973750e3b849ea6ced9f8a53a08301cfb0`. No independent holdout was accessed and no final policy was selected.

A useful follow-up would predeclare an independently sourced multilingual relationship verifier with an equivalent deterministic scan and measure whether semantic retrieval increases correct, grounded recoveries under the same evidence and statement-scope criteria. The present experiment demonstrates output preservation and method attribution. It cannot demonstrate additional semantic typed recovery because its acceptance condition requires an equivalent occurrence in the deterministic control. Reference availability is independent of semantic success once the bounded historical orchestration returns. This implementation does not measure latency independence or independent scientific performance.

Verification passed 245 targeted tests across 16 files and 1,299 standard backend tests across 76 files, including 18 new model-free tests. Both type checks and lints passed. The first research lint found unused destructured bindings in the CLI report assembly. The report fields were then selected explicitly, and the native benchmark was rerun. Git whitespace and the production rules-v2 freeze were verified against `d78617b7e9e45db17858286bdcd063fa59e4c36e`.

The pre-commit run passed 246 targeted tests and 1,300 backend tests, including the additional borrowed-reference regression. Both type checks and lints passed again.

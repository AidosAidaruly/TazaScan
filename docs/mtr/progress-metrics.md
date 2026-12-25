# MTR — Project Progress Metrics

**Project:** TazaScan — Capstone Project, individual development\
**Tracking:** TAZA-40 (In Progress); related risk task TAZA-41 (In Progress)\
**Original snapshot:** 25 December 2026, before the seven MTR tasks were added\
**Separate later snapshot:** 25 December 2026, approximately 13:59 UTC, after the seven MTR tasks were added and TAZA-40/TAZA-41 moved to In Progress\
**MTR deadline:** 27 December 2026, 23:59, as reported from Moodle (displayed time; time zone not independently verified)\
**Actual MTR submission date:** Not available; no submission or deadline compliance is assumed.\
**Status:** Local review draft, version 2. No publication, repository modification, or Word report is part of this package.

## 1. Evidence and scope

The baseline is a user-reported YouTrack snapshot of 26 tasks before the creation of TAZA-38 through TAZA-44. It is not a claim about the current total scope or current statuses. The project later added seven separate MTR tasks. They are not included retrospectively in the baseline or in its historical throughput counts. At creation they were Registered; the user subsequently reported that TAZA-40 and TAZA-41 moved to In Progress. No later issue-level status of the other new tasks is asserted; a later aggregate snapshot of the expanded scope is reported separately in Section 2.1.

The transition evidence is a user-reported inspection of YouTrack Activity for the 18 tasks marked Done in the baseline. Times are reproduced as displayed in YouTrack; their time zone has not been independently verified. The inspection identified the last visible transition into Done for six tasks. It is evidence of a recorded status change, not independent verification of the actual time at which the underlying work was completed. For twelve tasks, the last transition date is Unknown.

**Source records:**
- YouTrack original task-state snapshot, reported on 25 December 2026.
- Separate repeat YouTrack verification at approximately 13:59 UTC on 25 December 2026, as reported by the user: 33 tasks, 18 Done, 8 In Progress, and 7 Open / Registered.
- YouTrack Activity inspection of 18 tasks marked Done, reported by the user.
- User-reported YouTrack configuration correction and creation of TAZA-38–TAZA-44.
- PA2 plan: [project-plan-and-effort-estimate.md](https://github.com/AidosAidaruly/TazaScan/blob/pa2/docs/pa2/project-plan-and-effort-estimate.md) and [risk-register.md](https://github.com/AidosAidaruly/TazaScan/blob/pa2/docs/pa2/risk-register.md).
- MTR deadline: user-reported Moodle display, 27 December 2026 at 23:59; actual submission date unknown.

No independent live verification of YouTrack or Moodle was performed for this local package.

## 2. Original scope status

| State | Count | Share of original 26 tasks |
| --- | ---: | ---: |
| Done | 18 | 69.23% |
| In Progress | 6 | 23.08% |
| Open / Registered | 2 | 7.69% |
| Total | 26 | 100.00% |

**Unweighted task completion rate:** 18 / 26 × 100 = **69.23%**.

**Remaining work by task count:** 8 / 26 × 100 = **30.77%** (6 In Progress and 2 Open / Registered).

These counts are not weighted by task effort, complexity, or importance. They do not establish the percentage of the full diploma scope implemented, and they do not establish the minimum prototype implementation percentage on their own.

![Original task status: 18 Done, 6 In Progress, 2 Open](diagrams/task-status.svg)

*Figure 1. Original task status as of 25 December 2026, prior to the seven MTR scope additions.*

Data: [baseline-task-status.csv](evidence/baseline-task-status.csv). Separate scope addition: [scope-addition.csv](evidence/scope-addition.csv).

### 2.1. Scope change and separate later snapshot

Following creation of seven MTR tasks (TAZA-38 through TAZA-44) and the reported move of TAZA-40 and TAZA-41 to In Progress, the user rechecked the expanded YouTrack scope on 25 December 2026 at approximately **13:59 UTC**. The following aggregate snapshot is explicitly separate from the original 26-task baseline.

| State | Original scope (26) | Later expanded scope (33) | Share of later scope |
| --- | ---: | ---: | ---: |
| Done | 18 | 18 | 54.55% |
| In Progress | 6 | 8 | 24.24% |
| Open / Registered | 2 | 7 | 21.21% |
| Total | 26 | 33 | 100.00% |
| Remaining (In Progress + Open) | 8 | 15 | 45.45% |

The tracked scope increased by seven tasks (33 − 26); the aggregate Done count remained 18. The corresponding unweighted completion ratios are **69.23% (18/26)** and **54.55% (18/33)**. The change in denominator means these percentages are not a directly comparable progress time series, and the lower ratio is not evidence of lost work, reduced functionality, or individual issue reversals. The aggregate comparison does not independently reconstruct the later status of each original issue.

![Comparison of original and expanded task scope](diagrams/scope-comparison.svg)

*Figure 1a. Original and later task-state snapshots, 25 December 2026. Both bars use the same task-count scale; the expanded scope includes seven additional MTR tasks. The later snapshot was recorded at approximately 13:59 UTC, as reported by the user.*

Data: [updated-task-status.csv](evidence/updated-task-status.csv). The original [baseline-task-status.csv](evidence/baseline-task-status.csv), historical Activity evidence, weekly counters, and original burndown baseline remain unchanged.

## 3. Historical data limitation

The Done state in YouTrack was not configured as Resolved. Correcting that configuration on 25 December 2026 automatically assigned resolution dates on that day to previously completed issues. The resulting drop in the original YouTrack burndown from 26 to 8 remaining issues reflects the configuration correction, not a verified sequence of task completions. The original report was renamed to indicate that dates require verification.

The auto-assigned Resolved date is excluded from the reconstructed data. The user reported that no tasks were deleted, no statuses were manually changed during that correction, and the subsequent Activity inspection did not change task histories.

| Issue | Last visible Done transition (as displayed) |
| --- | --- |
| TAZA-12 | 2026-12-07 10:39 |
| TAZA-20 | 2026-12-07 11:09 |
| TAZA-14 | 2026-12-08 06:31 |
| TAZA-22 | 2026-12-08 07:21 |
| TAZA-25 | 2026-12-08 13:49 |
| TAZA-36 | 2026-12-24 12:19 |

Coverage: **6 / 18 = 33.33%** of the Done tasks have a recorded last transition; **12 / 18 = 66.67%** have Unknown dates. In particular, comments on TAZA-18 and TAZA-19 mention completion on December 7, but do not verify a transition into Done. TAZA-36 had previously been reopened; the table records its last visible transition, not every transition. TAZA-14 has a comment and a stale description with differing context, so the recorded Activity transition is used without equating it to an independent completion date.

The complete 18-issue evidence table is in [recorded-done-transitions.csv](evidence/recorded-done-transitions.csv). Unknown dates remain Unknown.

## 4. Recorded weekly throughput (partial indicator)

Formal historical Scrum velocity: **N/A**. Fixed-duration historical sprints and systematic issue-level effort estimates were not used. The following calendar intervals group only the six known last visible transitions in the original Done cohort; they do not measure the entire historical flow, time spent, or all completion/reopening events.

| Calendar interval (inclusive) | Recorded last Done transitions | Note |
| --- | ---: | --- |
| 01–06 December 2026 | 0 | Partial week; no recorded transition |
| 07–13 December 2026 | 5 | Five recorded transitions |
| 14–20 December 2026 | 0 | No recorded transition |
| 21–25 December 2026 | 1 | Partial week; one recorded transition |
| Unknown date (not allocated) | 12 | Excluded from weekly counters |

![Recorded weekly last Done transitions](diagrams/weekly-throughput.svg)

*Figure 2. Recorded weekly Done transitions, December 2026. Zero denotes no verified record, not zero completed work. Twelve unknown dates are excluded rather than distributed across weeks.*

Data: [weekly-throughput.csv](evidence/weekly-throughput.csv). A full historical velocity or reliable average actual weekly throughput is not calculated from these partial observations.

## 5. Burndown baseline and prospective tracking

A trustworthy full historical burndown cannot be reconstructed from the available data. The configuration-induced drop is not used as historical performance evidence, and the weekly transition chart is explicitly an alternative visualization, not a burndown curve.

| Date | Original scope | Done | Remaining |
| --- | ---: | ---: | ---: |
| 2026-12-25 | 26 | 18 | 8 |

![Single verified task-count baseline, eight remaining](diagrams/burndown-baseline.svg)

*Figure 3. Verified task-count burndown baseline as of 25 December 2026. The point is a state-based snapshot, not a reconstructed historical trend. No ideal line or historical trajectory is asserted.*

Data: [burndown-baseline.csv](evidence/burndown-baseline.csv).

The separate later snapshot gives a prospective starting point of **15 remaining tasks out of 33** for the expanded scope at approximately 13:59 UTC. It is recorded in [updated-task-status.csv](evidence/updated-task-status.csv). It does not replace the original eight-of-26 baseline. Do not connect these two points as a continuous burndown line: they describe different tracked scopes. Neither snapshot supplies an approved completion target for an ideal line.

For subsequent tracking, record dated snapshots of the original cohort separately from the MTR additions; if scope changes, document the change prospectively. Add actual points only after verification. An ideal line requires an approved completion target for the tracked backlog. The Moodle MTR submission deadline is not assumed to be the deadline for finishing all eight remaining original tasks.

## 6. Schedule variance

PA2 presents a planned ten-week schedule with five two-week work periods, for a **total planned allocation of 150 hours: 144 hours of planned work and 6 hours of contingency reserve (WP-12)**. It is a future/planned baseline, not an actual effort record and not evidence of five executed historical sprints.

| Planned period (PA2) | Planned work (h) | Reserve (h) | Total allocation (h) |
| --- | ---: | ---: | ---: |
| Weeks 1–2 | 30 | 0 | 30 |
| Weeks 3–4 | 30 | 0 | 30 |
| Weeks 5–6 | 30 | 0 | 30 |
| Weeks 7–8 | 30 | 0 | 30 |
| Weeks 9–10 | 24 | 6 | 30 |
| **Total** | **144** | **6** | **150** |

- Planned MTR deadline: **27 December 2026, 23:59** (reported Moodle display).
- Actual submission date/time: **Unknown / not available**.
- Official PA1 and PA2 due dates and actual Moodle submission times: **not provided**.
- Actual hours worked: **not systematically recorded**.
- Actual milestone schedule deviation: **N/A** until planned and actual dates are paired. If measured, use actual completion date/time minus planned due date/time (positive = late).
- Formal earned value Schedule Variance (SV = EV − PV): **N/A** because earned and planned value at the reporting cutoff are not established in comparable units.

No on-time or late-submission claim is made.

## 7. Cost variance

| Item | Evidence or limitation |
| --- | --- |
| Estimated monetary risk exposure (EMV) | 21,250 KZT (PA2 planning estimate) |
| Financial contingency | 25,000 KZT (PA2 proposed reserve) |
| Shared ChatGPT Plus subscription | USD 20/month, user-reported; used for multiple activities |
| Project-specific share of subscription | Not determined |
| Project-specific direct spending | No separately itemized expenditure reported; exact amount not verified |
| Planned operating-cost baseline | Not established from the supplied information |
| Actual Cost Variance | N/A |

Development is reported to rely mainly on personal hardware, open-source libraries, local NLP models, and free service tiers. The PA2 contingency is not an incurred expense or an operating budget, and EMV is not actual spending. Do not allocate the full subscription to TazaScan or treat the absence of itemized expenditure as proof that total attributable cost is zero.

A numerical planned-versus-actual cost deviation requires a verified operating-cost baseline and actual attributable expenses. Formal Earned Value Cost Variance (CV = EV − AC) is also unavailable.

## 8. Data integrity and next action

No missing dates, historical sprint history, actual work hours, expenditures, or submission dates have been inferred. The original snapshot, later scope addition and expanded snapshot, logged status events, partial throughput, separate prospective burndown starting points, and planning estimates are kept separate. The limitation is relevant to TAZA-40 and to the updated project risk tracked by TAZA-41.

Review all local files before deciding whether to integrate them into the existing MTR documentation branch. No branch, PR, Git tag, or Word report is modified or created by this package.

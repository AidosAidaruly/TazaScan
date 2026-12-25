# MTR — AI Assistance Log

Period: 25 December 2026 (student discussion and local preparation). This log records key prompt excerpts or clearly labelled summaries and the corresponding MTR artifacts, not a complete transcript. Review and extend if other tools or prompts were used.

| Tool | Key instruction / prompt excerpt or summary | Affected material |
| --- | --- | --- |
| ChatGPT | Asked to explain the Midterm Review requirements and align preparation with PA2 and TazaScan's actual scope. | MTR task plan, report structure |
| Skydive (student-supervised) | Requested investigation of why Done did not count as resolved on the Burndown report; correct configuration without deleting tasks or changing history; inspect Activity for recorded transitions and leave Unknown dates unchanged. | YouTrack state configuration, partial historical evidence |
| ChatGPT | “Не распределяй Unknown по неделям без подтверждения.” Separate recorded transitions, current snapshot and incomplete historical Burndown. | [Progress metrics](progress-metrics.md), CSV/diagrams |
| ChatGPT | “Не выдумывай даты, фактические часы или исторические спринты”; distinguish 150 total = 144 planned work + 6 reserve, original 18/26 versus later 18/33. | Metrics v2, [project plan](revised-project-plan.md) |
| Skydive (student-supervised) | Created seven MTR issues (TAZA-38–44) with actual names and initial states; no invented estimates, sprints or deadlines. | Prospective scope addition |
| ChatGPT | “Сверь docs/mtr/updated-risk-register.md ... с docs/pa2/risk-register.md: по каждому риску отдели подтверждённое от неизвестного.” | [Risk audit](audit/TAZA-41-risk-audit.md) |
| ChatGPT | Record the latest full backend timeout, separate isolated retest, needs_review API observations, synthetic validator outcomes, and unverified UI/real dataset. Do not close unverified tasks or change the branch. | [Test results](automated-test-results.md), [prototype evidence](prototype-demonstration.md), local check results |
| ChatGPT | Prepare a single local documentation package, preserving the original metric and risk evidence, without creating the Word report or altering GitHub. | MTR documentation package and index |

AI output was reviewed against the user's supplied logs and repository documentation where available. Do not use this log as evidence that unreported manual operations or tests took place. Add any relevant later prompts or other AI use before the final submission.

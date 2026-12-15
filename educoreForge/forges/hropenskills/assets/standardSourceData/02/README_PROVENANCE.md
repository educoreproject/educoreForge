# HR Open Skills Proficiency API snapshot 02: provenance

**What it is.** The HR Open Skills Proficiency API OpenAPI 3.1 document (`openapi 3.1.0`, `info.title "Skills Proficiency API"`,
`info.version 1.0`; the working group calls this release 0.9). The data model is under `components.schemas` (12 schemas). **The forge's pin**
(`parserDescriptor.ini` `defaultSnapshot=02`).

**What changed since snapshot 01** (SkillsData `4ae7045` → `0e29685`):
- `Competency.proficiencyLevel` is HR Open Common's `BaseScoreType` (with `ScoreNumericType` / `ScoreTextType`), beside `proficiencyLevelId`.
- New `CompetencyDefinition` (a local copy of a competency definition, following the DRAFT proposed HR Open Common
  `CompetencyDefinitionType`) and `CompetencyFrameworkReference`; `CompetencyCollection` gains `competencyDefinitions`.
- `CompetencyContext` is renamed `RelatedCompetency` and gains `evidenceTypeCodes` (an inline enum of seven DRAFT recommended codes, other codes
  allowed), `confidenceScore` and `verificationSourceName` (calculated proficiency use case); `relationshipType` documents `calculated`.
- `Competency.typeLabel` added.

**Acquisition class.** `working-repository`. Copied 2026-12-15 from `https://github.com/HROpen/SkillsData`, commit
`0e2968526f0ad6984f3bc40f53a932a451bd3458` (2026-12-11, branch `competency_common`, the last commit that touches the file), path
`schema/openapi.json` (`git show 0e29685:schema/openapi.json`), renamed `hropenSkillsApi_openapi.json`.

## Files (`SHA256SUMS` lists each)

| file | role |
|---|---|
| `hropenSkillsApi_openapi.json` | **the forge's source** (`parserDescriptor.ini` `sourceFile`) |
| `standardSourceLocation` | the provenance triple; its `upstreamUrl` is the root's `sourceUrl` |
| `SHA256SUMS`, this file | how to check the bytes |

If the upstream document changes, that is a new snapshot (03), never an edit of this one.

## Version

Unchanged from snapshot 01: `info.version` reads `1.0`, the working group names the release **0.9**, and `lib/hropenskillsHooks.js` stamps
0.9 from `standardSourceLocation` (`versionSource: 'provenance-file'`).

# HR Open Skills Proficiency API snapshot 01: provenance

**What it is.** The HR Open Skills Proficiency API OpenAPI 3.1 document (`openapi 3.1.0`, `info.title "Skills Proficiency API"`,
`info.version 1.0`; the working group calls this release 0.9). The data model is under `components.schemas` (10 schemas). **The forge's pin**
(`parserDescriptor.ini` `defaultSnapshot=01`).

**Acquisition class.** `working-repository`. Copied 2026-11-17 from a local clone of `https://github.com/HROpen/SkillsData` at commit
`4ae70453b4241822a7116c05df7797b2952abe26` (2026-11-12), path `schema/openapi.json`, renamed `hropenSkillsApi_openapi.json`.

## Files (`SHA256SUMS` lists each)

| file | role |
|---|---|
| `hropenSkillsApi_openapi.json` | **the forge's source** (`parserDescriptor.ini` `sourceFile`) |
| `standardSourceLocation` | the provenance triple; its `upstreamUrl` is the root's `sourceUrl` |
| `SHA256SUMS`, this file | how to check the bytes |

If the upstream document changes, that is a new snapshot (02), never an edit of this one.

## Version

The document's `info.version` reads `1.0`; the working group names this release **0.9** (`standardSourceLocation` `publishedVersion`).
The bundle stamps 0.9 with `versionSource: 'provenance-file'` through a bundle-local override in `lib/hropenskillsHooks.js` (TQ
2026-11-17). Remove the override when upstream `info.version` agrees.

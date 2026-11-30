# SCD snapshot 01 (scd-staging 439f092f): source errata

Each defect is carried VERBATIM. None is repaired; the Markdown is the source of truth (odite P0 survey Q4). Each is declared as
data in `lib/scdSourceProfile.json` and is **self-retiring**: if the source no longer shows a declared defect (upstream fixed it),
the loader refuses the forge, naming the erratum, until the erratum is removed. Any OTHER departure from the profile (a row with a
different cell count, an unexpected caption, header or markup line) refuses by name. The affected nodes carry `sourceErratum`.

| id | where | what the source says | how the forge carries it |
|---|---|---|---|
| D1 | Table 9, 5.6.7 isCompetencyDefinition, line 496 | the row has 5 cells where the header has 6. The cells read `O`, `0..*`, the Ord. and Card. vocabulary, so the missing cell is Range Includes. | `rangeIncludes` is ABSENT on `scd:RubricCriterionLevel/isCompetencyDefinition`. It is never filled from the spreadsheets (an older, different source; supervisor ruling P1-4). `ordinality` `O`, `cardinality` `0..*`, `sourceErratum` `D1`. |
| D2 | Table 7, lines 431 to 432 | the header has 4 columns (Concept, Definition, Domain, Range Includes) and both rows have 2 cells. Commit 5f2c9a3 removed the domain but kept the header. | no `domain` or `rangeIncludes` on the two method values; `sourceErratum` `D2` |
| D3 | Table 2, 5.1.8 referenceCode | Card. is `0.1*`, which is not UML notation (commit 6631de4 meant singular; the spreadsheets say `0..*`) | `cardinality` `0.1*` |
| D4 | Table 3 5.2.11 conformsTo; Table 6 5.4.7 conformsTo | the Ord. cell is empty | `ordinality` `''` |
| D5 | Table 8 5.5.2 name; Table 9 5.6.2 name | Ord. `M` with Card. `0..1` | carried as written |
| D6 | Table 2 5.1.3 competencyLevel and 5.1.6 hasCriterion (Card. `1`), 5.1.12 hasRubric (Card. `1..*`) | Ord. `O` with a minimum of 1 | carried as written |
| D7 | Table 5 | no Ref column (the vocabulary is section 5.3.1) | the associationType values carry the section `5.3.1` as `clauseRef`; it comes from the profile, not from a cell |
| M1 | Table 1, line 150 | `<tbody>` is opened and never closed before `</table>` (markup only, no cell changes) | the loader accepts exactly that missing line in Table 1 |
| M2 | Table 6, line 411 | a blank line inside the table, after `</tbody>` (markup only) | the loader accepts exactly one blank line in Table 6 |

D3 to D6 are modelling questions for the IEEE working group, not parse problems. M1 and M2 were found by the strict loader in P1;
P0's regex reader tolerated them silently (supervisor ruling, 2026-11-30: declared, self-retiring).

Also noted, not an erratum of the tables: `resources/context.jsonld` (2024) puts every term under `https://opensource.ieee.org/scd/`,
which contradicts Clause 8, and the older spreadsheets map `dct` to `https://purl.org/dc/terms/`, where Table 11 and 8.2 NOTE 1 say
`http`. The forge reads neither.

# SCD snapshot 01 (scd-staging 439f092f): source errata

Each defect is declared as data in `lib/sourceProfile/01.json` (this snapshot's own profile; a new snapshot has its own). Each is
**self-retiring**: if the source no longer shows a declared defect (upstream fixed it), the loader refuses the forge, naming the
erratum, until the erratum is removed from that snapshot's profile. Any OTHER departure from the profile (a row with a different cell
count, an undeclared empty normative cell, an undeclared definition mismatch, an unexpected caption, header or markup line) refuses by
name. The affected nodes carry `sourceErratum` (several ids are comma-joined, for example `D1,D8`).

**This is a census, not a list of what the parser tripped on** (AMENDMENT 1 item 6). Every column of every table was measured:
- cell counts per row;
- empty cells per column;
- Clause 5 / Clause 8 alias parity;
- the 8.1 rule that an SCD term's Clause 8 Description is its Clause 5 definition;
- the NOTE references.

| id | where | what the source says | how the forge carries it |
|---|---|---|---|
| D1 | Table 9, 5.6.7 isCompetencyDefinition, line 496 | the row has 5 cells where the header has 6 | **A declared INFERENCE, not verbatim.** The five cells are read as Ref, Property, Definition, Ord., Card. Ord. and Card. hold `O` and `0..*`, those columns' own vocabulary, so the missing cell is taken to be Range Includes. `rangeIncludes` is ABSENT on `scd:RubricCriterionLevel/isCompetencyDefinition`. It is never filled from the spreadsheets, which are an older, different source (supervisor ruling P1-4). |
| D2 | Table 7, lines 431 to 432 | the header has 4 columns (Concept, Definition, Domain, Range Includes); both rows have 2 cells. Commit 5f2c9a3 removed the domain but kept the header. | no `domain` or `rangeIncludes` on the two method values |
| D3 | Table 2, 5.1.8 referenceCode | Card. is `0.1*`, which is not UML notation (commit 6631de4 meant singular; the spreadsheets say `0..*`) | `cardinality` `0.1*` |
| D4 | 25 cells (see census) | **an empty cell in a normative column** (Ord., Card., Range Includes) of a Clause 5 property table. Ruled once: every such cell is a defect, each pinned. | carried as `''`; each pinned cell is stamped; an undeclared empty normative cell refuses |
| D5 | Table 8 5.5.2 name; Table 9 5.6.2 name | Ord. `M` with Card. `0..1` (both cells pinned) | carried as written |
| D6 | Table 2 5.1.3 competencyLevel and 5.1.6 hasCriterion (Card. `1`), 5.1.12 hasRubric (Card. `1..*`) | Ord. `O` with a minimum of 1. **Both cells are pinned**, so a fix of either the Ord. or the Card. retires the erratum. | carried as written |
| D7 | Table 5 | no Ref column (the vocabulary is the subsection 5.3.1) | the associationType values carry NO `clauseRef` (nothing is authored); the Option Set carries `sectionHeading`, its heading verbatim |
| D8 | 12 rows of Tables 13, 14, 17, 19, 20 (see census) | 8.1 says a term defined by SCD has "the Clause 5 definition" as its Clause 8 Description. For these 12 of the 39 `scd` rows it does not. The comparison ignores only a trailing "See NOTE n[ and NOTE m]" (Clause 5's own references) and surrounding whitespace. | both texts carried (`description`, `termDescription`); the Clause 8 row is stamped |
| M1 | Table 1, line 150 | `<tbody>` is opened and never closed before `</table>` (markup only, no cell changes) | the loader accepts exactly that missing line in Table 1 |
| M2 | Table 6, line 411 | a blank line inside the table, after `</tbody>` (markup only) | the loader accepts exactly one blank line in Table 6 |

## Rules that refuse without an erratum (no declared exception exists; AMENDMENT 2)

- **An empty cell in a Clause 8 table (12 to 20) or the namespace table (11) refuses by name.** None is empty at 439f092f. The id
  rows' `—` is text, not emptiness.
- **A Definition cell that mentions a NOTE must cite it in the declared form,** `See NOTE n[ and NOTE m].`, case and all, at the end.
  Any other phrasing ("See NOTES 3, 4", "see note 3") refuses, so a NOTE can never move from carried to omitted silently. All 43 such
  cells match at 439f092f. Clause 8 annotations cite other tables' NOTEs as "(Table 2 NOTE 5)". Those annotations are carried verbatim
  as text, and the rule does not read them.

## Census, measured at 439f092f

- **Cell counts:** every row of the 20 tables has its header's count, except D1 (one row) and D2 (two rows).
- **Empty cells:** 25, all in Clause 5 property tables, all D4.

  | table | column | rows |
  |---|---|---|
  | 2 | Range Includes | 5.1.18, 5.1.19 |
  | 3 | Range Includes | 5.2.9, 5.2.10, 5.2.13, 5.2.14 |
  | 3 | Ord. | 5.2.11 |
  | 4 | Range Includes | 5.3.8, 5.3.9 |
  | 6 | Range Includes | 5.4.6, 5.4.8, 5.4.9, 5.4.10, 5.4.11, 5.4.12 |
  | 6 | Ord. | 5.4.7 |
  | 8 | Range Includes | 5.5.9, 5.5.10, 5.5.11, 5.5.13, 5.5.14, 5.5.15 |
  | 9 | Range Includes | 5.6.8, 5.6.10, 5.6.11 |

  No Definition, alias, IRI, Namespace, Description or annotation cell is empty. An annotation of `—` is the source's own text, carried
  as written.
- **Alias parity:** all 9 Clause 5 / Clause 8 pairs name the same aliases in the same order.
- **8.1, one IRI per alias:** holds (0 violations). **8.1, Description = Clause 5 definition for scd terms:** 27 of 39 hold; the 12
  that do not are D8:

  | table | alias |
  |---|---|
  | 13 | isSupportedBy, hasMember, grantableBy |
  | 14 | hasRubric, resourceAssociation, isSupportedBy, hasSubframework |
  | 17 | isSupportedBy |
  | 19 | isSupportedBy, hasMember |
  | 20 | isCompetencyDefinition ("Rubric Criterion" where Clause 5 says "Rubric Criterion Level"), isSupportedBy |
- **NOTE references:** 42 Clause 5 definitions say "See NOTE n" (rows of Tables 1 to 9; measured on the forged nodes). Every NOTE named exists in its own table's NOTE block, and each is
  carried on the node as `referencedNotes`.
- **id rows:** 8.1 calls their IRI and Namespace cells "empty"; they hold `—`. This is read by declaration (`noIriCellText`) and
  restated as `—` by the round trip, so it is not an erratum of the tables. It is a wording mismatch between 8.1 and Tables 13 to 20,
  noted here.

D3 to D6 and D8 are modelling questions for the IEEE working group, not parse problems. M1 and M2 were found by the strict loader in
P1; P0's regex reader tolerated them silently (supervisor ruling, 2026-11-30: declared, self-retiring).

Also noted, not an erratum of the tables:
- `resources/context.jsonld` (2024) puts every term under `https://opensource.ieee.org/scd/`, which contradicts Clause 8.
- The older spreadsheets map `dct` to `https://purl.org/dc/terms/`; Table 11 and 8.2 NOTE 1 say `http`.

The forge reads neither.

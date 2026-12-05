# SCD-2022 snapshot 01 (scd-staging fbf2a0f6): source errata

Each defect is declared as data in `lib/sourceProfile/01.json` (this snapshot's own profile). Each is **self-retiring**: if the source
no longer shows a declared defect, the loader refuses the forge, naming the erratum, until the erratum is removed from the profile.
Any OTHER departure from the profile (a row with a different cell count, an empty cell, an unexpected caption, header, markup line or
NOTE row) refuses by name. A cell erratum is stamped on its node as `sourceErratum`.

**This is a census, not a list of what the parser tripped on.** The odite P1c survey measured every table: cell counts per row,
empty cells (none), the NOTE row of each table (its width, position, numbering, separators and trailing whitespace), the NOTE
citations, and each property's Ord. against its Card. The ids are this bundle's own. They are the draft forge's analogs where one
exists (`forges/scd/README_ERRATA.md`), renumbered because the two lists are not the same list.

| id | where | what the source says | how the forge carries it |
|---|---|---|---|
| E1 | Table 8, 5.5.2 `name`; Table 9, 5.6.2 `name` | Ord. `M` (mandatory) with Card. `0..1` (optional). The running text says the property is mandatory. The draft's D5. | Verbatim. Both cells are pinned; `sourceErratum` is `E1` on `scd2022:RubricCriterion/name` and `scd2022:RubricCriterionLevel/name`. |
| E2 | Table 2, 5.1.3 `competencyLevel`; 5.1.6 `hasCriterion` | Ord. `O` (optional) with Card. `1` (exactly one). The draft's D6. | Verbatim. Both cells of both rows are pinned, so a fix to either one retires it. `sourceErratum` is `E2`. |
| E3 | Table 5 | The table has no Ref column, though Tables 1 to 4, 6, 8 and 9 have one. The draft's D7. | No `clauseRef` on an option value; nothing is invented. A Ref column appearing refuses (retire it). |
| E4 | the NOTE rows of Tables 2, 3, 4, 6, 8, 9 | 13 NOTEs begin with a clause number (`NOTE 1—5.1.12 The controlled vocabulary terms ...`): numbered clauses of the edition that the transcription turned into NOTEs. Survey observation S1. | Verbatim, clause number included. None of the 13 is cited by a definition, so each is a declared omission of the round trip, its text as written. Each is pinned by table, NOTE and clause number. |
| M1 | the NOTE rows of Tables 1 (2), 2 (5), 5 (1), 8 (5), 9 (5) | The NOTE cell ends with the given number of spaces before `</td>`. Markup, not text. | The trailing spaces end no NOTE's text. A count that differs from the declared one refuses, whether it grew or shrank. |

**What the draft lists and this edition does not have:** D1 and D2 (short rows), D3 (`0.1*`), D4 (empty normative cells), D8
(Clause 5 and Clause 8 definitions that differ) and the draft's M1 and M2 (table markup). This edition's tables have every cell and
every skeleton line, and it has no Clause 8. The draft's D3 does not hold here: 5.1.8 `referenceCode` reads `0..*`.

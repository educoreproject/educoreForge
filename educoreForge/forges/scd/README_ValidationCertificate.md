# SCD forge bundle: validation certificate (snapshot 01, scd-staging 439f092f)

**DOMAIN, FIRST: "invented 0, lost 0" holds over the TABLES and the NOTEs their definitions refer to, NOT the whole document.**

What the round trip models:
- every present cell of Tables 1 to 9 (Clause 5), 11 (the namespaces) and 12 to 20 (Clause 8);
- the 36 NOTEs that definitions refer to;
- the captions and headings of the two option-set tables;
- the structure the tables state.

What is outside the domain, declared:
- the prose of Clauses 1 to 4, 6 and 7, and the running text of Clauses 5 and 8, including normative sentences outside the tables;
- Table 10 and its NOTEs (namespaces "suitable for" application profiles);
- the 16 NOTEs no definition refers to, among them every table's repeated NOTE 1 and NOTE 2, and the NOTEs of Tables 10 and 11;
- every caption except those of Tables 5 and 7.

A normative NOTE is inside the domain only if a definition refers to it. Example: the NOTE 3 under Table 5 ("The hasSubframework
property shall not be used unless both source and destination are instances of CompetencyFramework") is carried, because Table 5's
hasSubframework definition says "See NOTE 3".

**Status: in-process gates only (odite P1).** No DEV_ graph is built in P1 and no Docker is used. The build-level round trip and the
GOLD_EVAL_ promotion wait for P3 and for guardFixes F-1, F-3 and F-10.

| gate | instrument | result (odite P1, after AMENDMENT 1) |
|---|---|---|
| counts equal the P0 survey: 6 Classes, 92 Properties (CD 26, CF 18, RA 10, Rubric 12, RC 15, RCL 11), 2 Option Sets, 8 Option Values; plus 8 namespace nodes (Table 11) | `test/test-scdForge.js` (b) | PASS |
| 106 Clause 8 term rows: 100 with termIri (scd 39, dcterms 26, schema 16, dcat 6, ceasn 5, ceterms 3, adms 3, ceds 2), each REFERENCING its namespace node; 6 id rows with none | (c), (i) | PASS |
| errata census carried and pinned: D1 to D8, M1, M2; both directions (an erratum removed refuses; a source repaired refuses the stale erratum) | (d), (h), (i) | PASS |
| refusals by name (Clause 5/8 mismatch, undeclared short row, IRI outside its namespace, undeclared empty normative cell, undeclared definition mismatch) | (e), (i) | PASS |
| determinism (two forges byte-identical) | (f) | PASS |
| round trip over the graph double: invented 0, lost 0 over the domain above; two RED twins | (g), `roundTripValidator.js` | PASS |

## What the round trip's two sides still share (AMENDMENT 1 item 1)

The canonicaliser (source side) has its own reader of captions, rows, NOTE lines and headings. It derives the Clause 5 / Clause 8
pairing from the Clause 8 captions themselves ("(Table n)"). From the snapshot's profile (`lib/sourceProfile/01.json`) it reads only:
1. the source file name;
2. which tables are the class, property, option-set and namespace tables, and which table (10) is not carried;
3. each property table's owning class and each option set's owning property (the source states them only in prose captions);
4. the row-shape errata D1 and D2 (which cell of a short row is absent).

The emitter (graph side) reads the profile of the snapshot named by the graph root's `snapshotKey`, for one thing only: each table's
header list (the table shapes).

So a wrong row-shape erratum, a wrong ownership entry or a wrong header list in the profile would be wrong on both sides and cancel
out. Those entries are guarded elsewhere:
- the loader checks every header list and caption against the source;
- the ownership entries are checked by the counts in (b);
- D1's reading is a declared inference (README_ERRATA).

Figures, commands and logs: `system/management/zNotesPlansDocs/odite/P1/DEVLOG-P1.md`.

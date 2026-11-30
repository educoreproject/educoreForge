# SCD forge bundle: validation certificate (snapshot 01, scd-staging 439f092f)

**Status: in-process gates only (odite P1).** No DEV_ graph is built in P1 and no Docker is used. The build-level round trip and the
GOLD_EVAL_ promotion wait for P3 and for guardFixes F-1, F-3 and F-10.

| gate | instrument | result (odite P1) |
|---|---|---|
| counts equal the P0 survey: 6 Classes, 92 Properties (CD 26, CF 18, RA 10, Rubric 12, RC 15, RCL 11), 2 Option Sets, 8 Option Values | `test/test-scdForge.js` (b) | see the P1 gate report |
| 106 Clause 8 term rows carried: scd 39, dcterms 26, schema 16, dcat 6, ceasn 5, ceterms 3, adms 3, ceds 2, plus 6 id rows with no termIri | (c) | see the P1 gate report |
| errata carried verbatim, D1 stamped | (d) | see the P1 gate report |
| refusals by name (Clause 5/8 mismatch, undeclared short row, IRI outside its namespace) | (e) | see the P1 gate report |
| determinism (two forges byte-identical) | (f) | see the P1 gate report |
| round trip over the graph double: invented 0, lost 0; two RED twins | (g), `roundTripValidator.js` | see the P1 gate report |

The figures are written in `odite/P1/DEVLOG-P1.md` and the P1 gate report. This file is updated with them when the build-level round
trip runs (P3).

# SCD forge bundle: validation certificate (snapshot 01, scd-staging 439f092f)

**DOMAIN, FIRST: "invented 0, lost 0" holds over the TABLES, every NODE and every node PROPERTY, and the NOTEs their nodes carry. It
does NOT cover the whole document.**

What the round trip models:
- every present cell of Tables 1 to 9 (Clause 5), 11 (the namespaces) and 12 to 20 (Clause 8);
- every node of a source role, accounted for exactly once by its source row (see below);
- every node property;
- the NOTEs their nodes carry: the 36 cited by a definition, and the 2 Table 11 NOTEs carried on namespace nodes;
- the declared errata per row;
- the captions and heading of the two option-set tables;
- the structure the tables state.

What is outside the domain, declared:
- the prose of Clauses 1 to 4, 6 and 7, and the running text of Clauses 5 and 8, including normative sentences outside the tables;
- Table 10 and its NOTEs;
- the 14 NOTEs no node carries;
- every caption except those of Tables 5 and 7;
- searchText and depth (derived by the framework);
- the root's provenance fields (the framework's; the build attests them).

A normative NOTE is inside the domain only if a definition cites it. Example: Table 5's NOTE 3 ("The hasSubframework property shall
not be used unless both source and destination are instances of CompetencyFramework") is carried on the hasSubframework value.

**Status: in-process gates only (odite P1).** No DEV_ graph is built in P1 and no Docker is used. The build-level round trip and the
GOLD_EVAL_ promotion wait for P3 and for guardFixes F-1, F-3 and F-10.

## Gates and figures (odite P1, after AMENDMENT 3)

| gate | instrument | figure |
|---|---|---|
| the bundle's suite | `test/test-scdForge.js` | **88/88**; every assertion observed red first (P1 logs `red0-inWorktree.log`, `invertErrataChecks.log`, `invertAmendment1.log`, `invertAmendment2.log`, `invertAmendment3.log`, `injectedByte.log`) |
| node census | (b), (i) | root 1, DmeSupport 8 (Table 11), DmeClass 6, DmeProperty 92 (26/18/10/12/15/11), DmeOptionSet 2, DmeOptionValue 8 = **117 nodes**; **216 edges** (HAS_CLASS 6, HAS_PROPERTY 92, HAS_OPTION_SET 2, HAS_VALUE 8, HAS_SUPPORT 8, REFERENCES termNamespace 100) |
| Clause 8 | (c), (i) | 106 term rows: 100 with termIri (scd 39, dcterms 26, schema 16, dcat 6, ceasn 5, ceterms 3, adms 3, ceds 2), each REFERENCING its namespace node; 6 id rows with none |
| errata census, both directions | (d), (h), (i) | D1 1 row, D2 2, D3 1, D4 25, D5 2, D6 3, D8 12; M1, M2; an erratum removed refuses; a source repaired refuses the stale erratum |
| refusals by name | (e), (i), (j) | a Clause 5/8 mismatch, an undeclared short row, an IRI outside its namespace, a swapped scd IRI (8.2 a), an undeclared empty normative cell, an undeclared definition mismatch, an empty Clause 8 cell, a NOTE cited in another form |
| determinism | (f) | two forges byte-identical |
| round trip, graph double | (g), (j) | **clean, invented 0, lost 0**; the source states 1,670 statements: 1,570 compared, 100 explicitly omitted, pinned per kind (Table 10 cells 68, captions 18, NOTEs no node carries 14) |
| round trip, RED twins | (g), (j) | each fault names its gate:<br>a dropped termIri: lost;<br>a phantom orphan, a copy with edges (Property, Option Value), a second node for one row, a stableId off the rule, a duplicated edge: emission faults;<br>termCurie returned, clauseRef authored on a value, crossRefs filled: unread or ruled-property faults;<br>a removed or false sourceErratum, a NOTE dropped from or added to one node: lost or invented;<br>parentId, path, labels changed: faults;<br>a second root node, a node of another _source, an edge property changed or added: faults (AMENDMENT 3) |

## What the round trip's two sides still share

The canonicaliser (source side) has its own reader of captions, rows, NOTE lines and headings. It derives the Clause 5 / Clause 8
pairing from the Clause 8 captions themselves ("(Table n)"). From the snapshot's profile (`lib/sourceProfile/01.json`) it reads only:
1. the source file name;
2. which tables are the class, property, option-set and namespace tables, and which table (10) is not carried;
3. each property table's owning class and each option set's owning property (the source states them only in prose captions);
4. the row-shape errata D1 and D2 (which cell of a short row is absent);
5. the erratum lists, to state which rows carry which erratum;
6. the Table 11 NOTE attachments (NOTE 1 to dcterms and schema, NOTE 2 to ceds).

The emitter (graph side) reads, from the profile of the snapshot named by the root's `snapshotKey`, only each table's header list
(the table shapes). It also reads the declaration's `stableUriPropertyName`, to name the framework fields. It restates the identity,
path and label rules itself, rather than importing them from the walk.

So a wrong entry of those kinds in the profile would be wrong on both sides and cancel out. Each is guarded elsewhere:
- the loader checks every header list and caption against the source, and checks each erratum against the source (self-retiring);
- ownership is checked by the counts in (b);
- the NOTE attachments are declared, with their reason, in the profile.

Figures, commands and logs: `system/management/zNotesPlansDocs/odite/P1/DEVLOG-P1.md`.

# SCD-2022 forge bundle: validation certificate (snapshot 01, scd-staging fbf2a0f6)

Round trip over the graph double of snapshot 01: 479 source statements, 445 compared, 34 omitted (12 suitableNamespaceTable, 8 tableCaption, 14 unreferencedNote); invented 0, lost 0, roundTripClean true.

**DOMAIN, FIRST: "invented 0, lost 0" holds over the TABLES, every NODE and every node PROPERTY, and the NOTEs their nodes carry. It
does NOT cover the whole document.**

What the round trip models (`lib/scd2022RoundTripPair.js`, verdict version `scd2022RoundTripVerdict-1`):
- every cell of Tables 1 to 9 (Clause 5);
- every node of a source role, accounted for exactly once by its source row: 58 nodes (6 classes, 42 properties, 2 option sets,
  8 option values); an orphan, a second node for one row, a stableId or path off the identity rule, a parentId that is not the
  owner, wrong labels, a duplicated edge, a second root, a node of another `_source` and an undeclared edge property are faults;
- every node property: a compared statement, a ruled check, or a framework field; any other property is a fault;
- the 23 NOTEs cited by a definition, each keyed by the node that carries it;
- the declared cell errata per row (E1, E2);
- the captions and headings of the two option-set tables;
- the structure: classes, properties, option sets and option values.

Explicitly omitted and counted (each with its text): Table 10's 12 cells (ruling R3); the 14 NOTEs no definition cites (the NOTE 1
and NOTE 2 under each property table, Table 6's NOTE 3, and Table 10's NOTE); the 8 captions other than Tables 5 and 7.

NOT modelled: the prose of Clauses 1 to 4, 6 and 7 and the running text of Clause 5; row order; the NOTE row's markup whitespace (M1);
`searchText` and `depth` (derived by the framework); the root's provenance fields.

**What the two sides share.** The canonicalizer has its own reader of captions, rows, the colspan NOTE row and headings. It shares no
code with the loader or the walk. Both sides take from the snapshot's profile: the table list and kinds, the header lists, which tables
are option sets (and their owning class and property), which table is not carried, and the cell errata (E1, E2). The canonicalizer's
own rule for NOTE text is that a NOTE ends at its last non-space character.

**Gates in `test/test-scd2022Forge.js`.** Each was observed failing before the bundle existed (0 of 82 passed, exit 1). The round trip
is clean. The omission counts are pinned per kind. 19 graph twins are observed RED: the four the work order names (a dropped NOTE, an
extra property row, a duplicate node, an unread cell) and 15 emitter guards. Two twins round-trip CLEAN by design: shuffled labels
with a replay block label, and a bridge pair label. Nine source fixtures are refused by name, and one byte appended to the snapshot is
refused at source verification. The errata are checked both ways: removed from the profile, and outlived by a repaired source.

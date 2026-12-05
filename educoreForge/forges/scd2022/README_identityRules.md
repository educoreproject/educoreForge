# SCD-2022 (IEEE 1484.20.3-2022, the 2022 edition): identity rules

Identity is the edition's own. A node is named by Clause 5 aliases, owned by their class's table (`lib/scd2022Identity.js`).
`stableUriPropertyName` is `scd2022StableId`. Nothing is borrowed from another standard (FBB-001).

| role | stableId | example | count (snapshot 01, fbf2a0f6) |
|---|---|---|---|
| DmeStandardRoot | `scd2022:root` | | 1 |
| DmeClass | `scd2022:<Class>` | `scd2022:CompetencyDefinition` | 6 (Table 1) |
| DmeProperty | `scd2022:<Class>/<property>` | `scd2022:RubricCriterionLevel/score` | 42 (Tables 2, 3, 4, 6, 8, 9: 11, 7, 6, 5, 7, 6) |
| DmeOptionSet | `scd2022:<Class>/<property>/vocab` | `scd2022:ResourceAssociation/associationType/vocab` | 2 (Tables 5, 7) |
| DmeOptionValue | `scd2022:<Class>/<property>/vocab/<value>` | `scd2022:Rubric/method/vocab/automated` | 8 (6 + 2) |

## One standard family, two editions (rulings R1 and R2, DECOROUS_INKWELL, odite P1c GO, 2026-12-05)

The 2022 edition and the later working draft are two releases of ONE standard. Both declare the family `SCD`, by the PESC precedent
(ruling A5): one family, and a distinct `standardKey`, `_source` and prefix per release. The edition is its own standard in the graph:

| | 2022 edition (this bundle) | working draft (`forges/scd`) |
|---|---|---|
| standardKey | `scd2022` | `scd` |
| `_source` | `SCD-2022` | `SCD` |
| stableId prefix | `scd2022:` | `scd:` |
| per-standard label stem | `Scd2022` (`Scd2022Class`, `Scd2022Property`, ...) | `Scd` |
| nativeIdentifierPropertyName | null: this edition has no Clause 8, so no term IRI | `termIri` |

The bundle has its own reader (R1 b). `forges/scd` is not touched; its output is byte-identical with and without this bundle.

## What is not carried (ruling R3)

Table 10 (Clause 6, "Limited set of widely used public namespace schemas") lists six namespaces an application profile may draw on.
No SCD term names one of them, so it is read strictly, its 12 cells and its NOTE are declared omitted by the round trip, and no node
is made for them. The edition has no namespace node and no `HAS_SUPPORT` edge (`ownershipRuleDeclaration.json`).

## What is carried, verbatim

Each row's cells under the profile's column names (`lib/sourceProfile/01.json`, `columnPropertyNameByHeader`): `clauseRef` (Ref),
`name` (the alias), `description` (Definition), `range` (Range), `ordinality` (Ord.), `cardinality` (Card.), and `domain` (Table 7).
The Range column is carried as `range`, not `rangeIncludes`: it is this edition's own header. Which draft column it corresponds to
(Range Includes) is stated as data in the pairing file, not by renaming. A definition's "See NOTE n" carries that NOTE's text as
`referencedNotes`. An option set carries the caption of its table as its name, and the heading the table sits under as `sectionHeading`.

## The edition pairing: who asserts it (ruling R5)

Each of the 58 nodes of this edition (6 classes, 42 properties, 2 option sets, 8 option values) is joined to the draft node it was
revised as by one `DECLARED_CORRESPONDENCE` edge with `sourcePredicate` `edc:revisedAs` (subject: the 2022 node; object: the draft
node). The pairing rule and the roster are data: `bridges/scd2022EditionPairing.json`.

**EDUcore asserts the pairing**, under rule 2: a 2022 row pairs with the draft row of the same class and alias, exactly as written.
A row with no draft counterpart would stay an orphan, named, and is never nearest-matched (R6). Neither edition states the pairing.
The edge's `declaredBy` field reads `SCD-2022` only because the bridge framework's door requires `declaredBy` to equal the subject's
source, `declaredBy === subjectSource` (`lib/bridge-framework/graphSeamRules.js`). The edge's `mappingProvider` names EDUcore as the party that made the assertion.
The same statement is in the bridge declaration's header (`bridges/scd2022Bridging.js`) and the pairing file.

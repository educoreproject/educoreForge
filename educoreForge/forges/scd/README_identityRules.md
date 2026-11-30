# SCD (IEEE 1484.20.3, working draft): identity rules

Identity is SCD's own. A node is named by Clause 5 aliases, owned by their class's table (`lib/scdIdentity.js`).
`stableUriPropertyName` is `scdStableId`. Nothing is borrowed from another standard (FBB-001).

| role | stableId | example | count (snapshot 01, 439f092f) |
|---|---|---|---|
| DmeStandardRoot | `scd:root` | | 1 |
| DmeSupport | `scd:namespace:<prefix>` | `scd:namespace:ceds` | 8 (Table 11) |
| DmeClass | `scd:<Class>` | `scd:CompetencyDefinition` | 6 |
| DmeProperty | `scd:<Class>/<property>` | `scd:RubricCriterionLevel/score` | 92 |
| DmeOptionSet | `scd:<Class>/<property>/vocab` | `scd:ResourceAssociation/associationType/vocab` | 2 |
| DmeOptionValue | `scd:<Class>/<property>/vocab/<value>` | `scd:Rubric/method/vocab/automated` | 8 |

## Why the stableId is not the IRI, though the standard says the IRI identifies the term

Clause 8.1: "An alias names a term but does not identify it. … The IRI is the identifier of the term." The forge agrees about TERMS. But
a node here is not a term. It is a term's ROW in one class's table, and the IRI does not separate the rows (measured at 439f092f):
- `description` has one IRI (`dcterms:description`) in 6 classes;
- `hasPart`'s IRI is a Property of two classes and also an associationType Option Value;
- the 6 `id` rows have no IRI at all (8.1: "Not a term").

So the stableId is structural (class + alias). The IRI is carried VERBATIM beside it as `termIri`, with `termNamespace` (the
Namespace cell) and `termDescription` and `scdAnnotation`. The same `termIri` on two nodes is the standard's own statement that they
are the same term. `nativeIdentifierPropertyName` is `termIri`.

The forge derives NO prefixed form of the IRI (AMENDMENT 1 item 4). Table 11 is carried verbatim as eight namespace nodes. Each term
node REFERENCES the namespace node its Namespace cell names (locator `termNamespace`), so the prefix-to-IRI link is checkable from the
graph alone. A bridge keys on `termIri`, and derives any prefixed form it needs itself.

## The cross-snapshot correspondence rule (critique F3; AMENDMENT 1 item 3)

When a new snapshot (02) is forged, a node of 02 is the SAME node as a node of 01 when:
1. **class + termIri:** both are rows of the same class (or both are option values of the same set) and carry the same `termIri`.
   This holds even when the alias was renamed; the change record says "renamed", not "removed + added".
2. **class + alias:** when either side carries no `termIri`, the same class and alias. This covers the `id` rows. It is also how the
   **2022 published edition** pairs with this draft (TQ ruling Q10). That edition is forged as its OWN bundle (P1c; AMENDMENT 2
   item 6), not as a snapshot of this one, so the two sit in one graph under different stableIds. It has no Clause 8, so it carries no
   `termIri`, and a cross-bundle comparison pairs it with the draft by class + alias only, saying so for every pair it makes that way.
3. **Anything else is a new node**, and the old one is removed. This includes a property moved between classes: the same term in a
   different class's table is a different row.

A node whose stableId is unchanged but whose `termIri` changed is NOT the same node by rule 1. The change record must name it ("the IRI
under this alias moved"), because a declared-identity bridge keyed on the old IRI would otherwise retarget silently.

**The version-follow change record therefore diffs carried properties, not only nodes and edges:**
- `termIri` above all;
- then `termNamespace`, `description`, `termDescription`, `scdAnnotation`, `rangeIncludes`, `ordinality`, `cardinality` and
  `referencedNotes`.

Every difference is explained in the record, as RT-12 requires. Judged decisions keyed on a stableId (P2 onwards) follow rule 1, not
the stableId alone.

## Details
- A Property belongs to its owning class's table, so the 92 rows give 92 nodes over 43 distinct aliases.
- `vocab` is SCD's own word: 8.2 a) places concept schemes under `https://purl.ieee.org/sa/scd/vocab/`.
- An Option Value whose term is also a Property (conformsTo, hasMember, hasPart, hasSubframework, isSupportedBy, requires) is its own
  node, with the same `termIri` as the Property.
- No value is authored by the forge (AMENDMENT 1 item 2):
  - an Option Value has no `clauseRef`, because its table has no Ref column;
  - an Option Set carries `sectionHeading`, the heading its Clause 5 table sits under, verbatim (`5.3.1 Controlled vocabulary for
    ResourceAssociation Type`, `5.4 Rubric`);
  - the method scheme's IRI stays in its values' `scdAnnotation` text.
- A name outside `[A-Za-z][A-Za-z0-9]*` is refused, never repaired. Measured: none is, so nothing is percent-encoded.
- `stableIdPattern`: `^scd:(root|namespace:N|N(/N(/vocab(/N)?)?)?)$` with `N` = `[A-Za-z][A-Za-z0-9]*`, trimmed.
- **The version label is commit-bound** (`1484.20.3 working draft 2026-11-05 (439f092f)`). An approved edition has no commit, so its
  snapshot will state its own label in its own `standardSourceLocation`. The label is snapshot data, never a rule of this bundle.

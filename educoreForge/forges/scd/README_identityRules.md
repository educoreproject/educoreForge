# SCD (IEEE 1484.20.3, working draft): identity rules

Identity is SCD's own. A node is named by Clause 5 aliases, owned by their class's table (`lib/scdIdentity.js`).
`stableUriPropertyName` is `scdStableId`. Nothing is borrowed from another standard (FBB-001).

| role | stableId | example | count (snapshot 01, 439f092f) |
|---|---|---|---|
| DmeStandardRoot | `scd:root` | | 1 |
| DmeClass | `scd:<Class>` | `scd:CompetencyDefinition` | 6 |
| DmeProperty | `scd:<Class>/<property>` | `scd:RubricCriterionLevel/score` | 92 |
| DmeOptionSet | `scd:<Class>/<property>/vocab` | `scd:ResourceAssociation/associationType/vocab` | 2 |
| DmeOptionValue | `scd:<Class>/<property>/vocab/<value>` | `scd:Rubric/method/vocab/automated` | 8 |

**Why the Clause 8 IRI is not the stableId.** The IRI does not separate the nodes (measured at 439f092f):
- `description` has one IRI (`dcterms:description`) in 6 classes;
- `hasPart`'s IRI is a Property of two classes and also an associationType Option Value (Table 16's preamble says the same IRI
  serves both forms);
- the 6 `id` rows have no IRI at all (8.1: "Not a term").

The IRI is carried VERBATIM beside the identity as `termIri`, with:
- `termNamespace` (the Namespace cell);
- `termCurie`, which is `<termNamespace>:<termIri after Table 11's namespace IRI>`, for example `ceds:P001469` or
  `scd:vocab/rubricMethod/automated`;
- `termDescription` and `scdAnnotation`.

So "the same `termIri` on two nodes" is the standard's own statement that they are the same term. The bridge (P2), not the
forge, makes that into an edge. `nativeIdentifierPropertyName` is `termIri`.

- A Property belongs to its owning class's table, so the 92 rows give 92 nodes over 43 distinct aliases.
- `vocab` is SCD's own word: 8.2 a) places concept schemes under `https://purl.ieee.org/sa/scd/vocab/`.
- An Option Value whose term is also a Property (conformsTo, hasMember, hasPart, hasSubframework, isSupportedBy, requires) is its
  own node, with the same `termIri` as the Property.
- The `method` Option Set carries `schemeIri` `https://purl.ieee.org/sa/scd/vocab/rubricMethod`. It is read from every value's SCD
  annotation by a declared pattern, and the values must agree.
- A name outside `[A-Za-z][A-Za-z0-9]*` is refused at mint, never repaired. Measured: no name is outside it, so nothing is
  percent-encoded.
- `stableIdPattern`: `^scd:(root|N(/N(/vocab(/N)?)?)?)$` with `N` = `[A-Za-z][A-Za-z0-9]*`, trimmed.

**Stability.** A stableId moves only if the standard renames a class or an alias. A re-forge of a later commit is a new snapshot
(`02`). Its identity changes are named in the version-following change record.

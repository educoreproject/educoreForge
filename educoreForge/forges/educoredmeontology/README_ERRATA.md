# EDUcoreDmeOntology forge: errata

**None.** No statement of snapshot 01 (`educoreOntology.ttl`, `educoreOntologyShapes.ttl`, version 0.1) was found wrong, dangling or
unreadable. Every predicate has a disposition, every object that names a term names one the files define, and every blank node is a
list cell. The round trip restates every triple; nothing is omitted.

One count note, not a defect in the Turtle: the work order speaks of twenty borrowed terms. The files describe **21** subjects outside
`https://w3id.org/EDUcore/` (counted by rdflib in `test/independentCount/`, and by the forge).

A future erratum is recorded here, with an id (E1, E2, ...), and reported to the ontology's author; the forge never repairs the source.

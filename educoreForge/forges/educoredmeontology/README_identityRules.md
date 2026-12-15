# EDUcoreDmeOntology forge: identity and version rules

The forge reads EDUcore's own ontology, two Turtle files held as snapshot 01 (`assets/standardSourceData/01/`): `educoreOntology.ttl`
(the classes, properties, concept schemes and concepts) and `educoreOntologyShapes.ttl` (the SHACL shapes). Both are read by the
repo's one Turtle reader, `lib/turtle-reader`. Code: `lib/educoredmeontologyIdentity.js` and `lib/educoredmeontologyVersion.js`.

## Names

| item | value |
|---|---|
| standardKey (bundle token) | `educoredmeontology` |
| standardSource (`_source` of every node) and family | `EDUcoreDmeOntology` |
| standardKind | `ontology` (the ontology's own `skos:notation` for `edc:ontologyStandard`) |
| per-standard label stem | `Educoredmeontology` (`EducoredmeontologyClass`, `EducoredmeontologyConcept`, ...) |
| root | stableId `educoredmeontology:root`, label `EducoredmeontologyRoot` |
| licence | MIT (the files' own `dcterms:license`) |

The stem follows the neighbours' form: the standard key with its first letter raised (`Dcterms`, `Scd`, `Pescld`'s `PescLd`).

## A term's identity

**An own term's stableId is its CURIE as written**, under the prefixes the two files themselves declare: `edc:Meaning`,
`edc:MeaningShape-inHub`, `edc:ontology/shapes`. **A borrowed term's stableId is `educoredmeontology:borrowed/<its CURIE>`**
(`educoredmeontology:borrowed/skos:Concept`), and its bare CURIE is carried as `termCurie` (Phase 5b, JOCULAR_EASEL 2026-12-12,
amending D5). No stableId starts with `http`.

Why the borrowed scope: another standard may store the same bare CURIE as a stableId of its own (one forged standard stores 19 `skos:` ids), and
in a graph holding both, a replay merged eight of the ontology's borrowed nodes onto that standard's. The rule is by namespace (all 21
borrowed terms: `skos:`, `dcterms:`, `prov:`, `sssom:`, `vann:`), not by which ids happened to collide. The scope shares the root's
token (`educoredmeontology:root`, `educoredmeontology:root/embedText/<sha256>`) so that the SSSOM subject rule
(`lib/edc-uri/subjectCurie.js`, RULING BR2: the prefix before the first `:` is a plain name) admits it; the first form proposed,
`EDUcoreDmeOntology/borrowed/<curie>`, failed that rule (measured, `dataStores/educoreOntologyForge_121126/p5b/step1/`). The own
prefix is data (`ownPrefixName: "edc"` in the source profile); a snapshot binding it away from `https://w3id.org/EDUcore/` is refused,
and so is a borrowed term written under it. The round trip recovers a borrowed term's subject from `termIri` and its CURIE from
`termCurie` (a compared `curie` statement), never from the stableId. The full IRI is carried as `termIri`,
which is the term's own identifier in the standard (`nativeIdentifierPropertyName`). The stableId is also stamped as
`educoredmeontologyStableId` (the framework's stable-URI slot; it cannot be `termIri`, which holds a different string).

Refused by name, never repaired:
- an IRI no declared prefix covers (its CURIE cannot be written, and none is guessed);
- an IRI two declared prefixes cover (ambiguous);
- a prefix named `http` or `https` (the CURIE would read as an IRI);
- a local name outside `[A-Za-z][A-Za-z0-9_.-]*` in `/`-separated segments;
- one prefix bound to two IRIs across the two files.

**The naming rule.** The ontology's own terms sit directly under the EDUcore root, `https://w3id.org/EDUcore/`, which also addresses
layers, assertions, manifests and the rest. So a term in the own namespace may not take, as the first `/`-segment of its local name,
a literal first segment of the address scheme. Those segments are **read at run time** from `lib/edc-uri/uriScheme.json`
(`kindList[].template`, first segment, placeholders excepted), never copied: today `agent`, `agents`, `assertion`,
`decisionSchemaBlock`, `layer`, `manifest`, `manifests`, `ontologies`, `registry`, `schemaBlock`, `scheme`. Nor may it take the standard's own name,
`EDUcoreDmeOntology`. The two document headers pass: `edc:ontology` and `edc:ontology/shapes` in snapshot 01 (0.1), and
`edc:ontologies/dme` and `edc:ontologies/dme/shapes` in snapshot 02 (0.4, the address TQ ruled on 2026-12-12). Since ontologyAddresses-121526
the scheme declares the ontology document's address, so `ontologies` is reserved as well. The exemption from the scheme's rule names
**exactly those two headers** (`schemeReservedDocumentIriList` in the source profile): a header at any other reserved address is refused.
`ontology` (0.1) is not reserved by the scheme; the forge refuses it to a term by reading the document's own header.

## The version

**The version is the last `/`-segment of the ontology file's `owl:versionIRI`**: `<https://w3id.org/EDUcore/ontology/0.1>` gives `0.1`
(snapshot 01); `<https://w3id.org/EDUcore/ontologies/dme/0.4>` gives `0.4` (snapshot 02). The header is found by its `rdf:type
owl:Ontology`, never by its address, and no address is held in code. The framework checks the version against `publishedVersion` in
the snapshot's `standardSourceLocation`. `parserDescriptor.ini` pins snapshot 02 as the default; snapshot 01 still forges and round-trips.

**The two files agree when their `owl:versionInfo` strings are equal** (today both say `"0.1 draft"`). Each file has exactly one
`owl:Ontology` header stating exactly one `owl:versionInfo`. A snapshot whose files disagree is refused. If the shapes file also states
an `owl:versionIRI`, it must give the same version.

**One version, one text** (work order 4.2). A snapshot is refused if another snapshot directory beside it states the same version
with a different text (any file's sha256 differs). A sibling directory that cannot be read or versioned is refused by name, never
passed over. So a changed ontology must carry a new version label: the test proves a copy of snapshot 01 changed by one character and
still saying 0.1 is refused by name, and the same copy saying 0.2 is admitted.

## Roles

| subject | role | parent, by |
|---|---|---|
| an `owl:Ontology` header (one per file) | DmeSupport (`EducoredmeontologyDocumentHeader`) | root, HAS_SUPPORT |
| a subject outside `https://w3id.org/EDUcore/` (a borrowed term) | DmeSupport (`EducoredmeontologyBorrowedTerm`) | its file's header, HAS_SUPPORT |
| `owl:Class` | DmeClass | root, HAS_CLASS |
| `owl:ObjectProperty`, `owl:DatatypeProperty`, `owl:AnnotationProperty` | DmeProperty | root, HAS_PROPERTY |
| `skos:ConceptScheme` | DmeOptionSet | root, HAS_OPTION_SET |
| a concept (`edc:ClaimKind`, `MeaningKind`, `ProvenanceTier`, `RegistrationStatus`, `Relation`, `StandardKind`) | DmeOptionValue | its one `skos:inScheme` scheme, HAS_VALUE |
| `sh:NodeShape`, `sh:PropertyShape`, `sh:SPARQLConstraint` | DmeSupport | root, HAS_SUPPORT |
| an untyped subject stating `sh:prefix` (`edc:PrefixEdc`) | DmeSupport (`EducoredmeontologyPrefixDeclaration`) | root, HAS_SUPPORT |

`owl:NamedIndividual` and the OWL property characteristics (`Functional`, `InverseFunctional`, `Symmetric`, `Transitive`) are carried
in `rdfTypeList` without deciding a role. Any other type, or a term with two role-deciding types, is refused.

## Why the root carries nothing extra

The framework lets a root carry extra properties only for the bundles in `MIGRATING_BUNDLE_LIST` (`lib/forge-framework/rootNode.js`).
So the headers' statements (title, licence, version IRI, preferred prefix) ride on the two header nodes, and the root carries the
framework's fields only.

## Embed-text nodes (Phase 5)

The ontology's descriptive texts are embedded through the framework's embed-text route (`embedTextDeclaration` in
`lib/educoredmeontologyForgeDeclaration.js`; the design authority's list, 2026-12-12): `skos:definition` (`description`),
`rdfs:comment` (`comment`), `skos:scopeNote` (`scopeNote`), `sh:message` (`shapeMessage`) and the header's `dcterms:description`
(`documentDescription`). NOT labels, names, notations, addresses or codes; NOT the shapes' `edc:proof` or `edc:statesRule`. The
framework mints one `DmeEmbedText` node per DISTINCT trimmed text, label `EducoredmeontologyEmbedText`, stableId
`educoredmeontology:root/embedText/<sha256 of the text, 64 lower-case hex>`, and one `(text)-[:EMBEDS_TEXT_OF]->(term)` edge per
(text, term) pair. Its vector, when a build makes one, is `textEmbedding` under the index `<graphName>_embedText_vector`.
`STABLE_ID_PATTERN` admits that one form under the root token, and the CURIE alternative never takes the root token as its prefix.
Counts: snapshot 01, 147 text nodes and 148 edges; snapshot 02, 168 and 169 (one text, "No physical form yet.", describes two terms);
both equal an rdflib count committed before the declaration (`test/independentCount/embedTextCounts-0N.json`, 3ffea15d).
**Declaring them changed snapshot 01's forged block**: Phase 3's manifest `4faa18aa…` no longer reproduces, by design.

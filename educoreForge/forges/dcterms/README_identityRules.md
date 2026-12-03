# Identity rules: the DCMI Metadata Terms forge (`forges/dcterms`)

odite P1b, 2026-12-03. Code: `lib/dctermsIdentity.js`, `lib/dctermsWalk.js`, `lib/dctermsSourceProfile.json`.

**The stableId IS the term's IRI, verbatim** (the CEDS pattern: the source has native IRIs). `termIri`, the bundle's
stableUriPropertyName, names it, so `termIri === stableId` on every node.

| role | stableId | from (source) | count | per-standard label |
|---|---|---|---|---|
| DmeStandardRoot | `http://purl.org/dc/terms/` | the namespace node the source describes | 1 | DctermsRoot |
| DmeClass | e.g. `http://purl.org/dc/terms/Agent` | rdf:type rdfs:Class | 22 | DctermsClass |
| DmeProperty | e.g. `http://purl.org/dc/terms/title` | rdf:type rdf:Property | 55 | DctermsProperty |
| DmeSupport | e.g. `http://purl.org/dc/terms/W3CDTF` | rdf:type rdfs:Datatype (a syntax encoding scheme) | 12 | DctermsSyntaxEncodingScheme |
| DmeSupport | e.g. `http://purl.org/dc/terms/LCSH` | rdf:type dcam:VocabularyEncodingScheme | 9 | DctermsVocabularyEncodingScheme |

`stableIdPattern`: `^http://purl\.org/dc/terms/([A-Za-z][A-Za-z0-9-]*)?$` (the hyphen is needed: `ISO639-2`, `ISO639-3`). A subject
outside the namespace, or a local name outside the pattern, is refused, never repaired.

- **name** is the local name (`title`), because that is what every other standard's CURIE says (`dcterms:title`). DCMI's
  `rdfs:label` ("Title") rides as `label`.
- **The role comes from exactly one rdf:type** in `termReadingByTypeIri`. `dcterms:Agent` is typed both `rdfs:Class` and
  `dcterms:AgentClass`; AgentClass is a carried-only type, so Agent is a DmeClass and `rdfTypeList` keeps both. A type the profile
  neither maps nor carries is refused by name.
- **The encoding schemes are DmeSupport, not DmeOptionSet** (supervisor ruling, gate 1): a vocabulary encoding scheme names a
  vocabulary DCMI does not enumerate here (LCSH, MESH, DDC …), so an Option Set would have no values; DCMIType's values live in another
  file and namespace (`/dcmitype/`); a Datatype is a syntax rule, not a value list.
- **Every term hangs from the root** (HAS_CLASS, HAS_PROPERTY, HAS_SUPPORT), parentId the root, path its local name. DCMI states
  almost no domains (rdfs:domain 3, dcam:domainIncludes 1); the domain statements are data (crossRefs, REFERENCES), never the
  structural parent. That is the CTDL-family rule: no domain means the root.

## Carried, verbatim

| property | source predicate | note |
|---|---|---|
| description | rdfs:comment @en | DCMI's "Definition" |
| usageNote | dcterms:description @en | DCMI's "Comment"; on 52 terms |
| label | rdfs:label @en | |
| issued | dcterms:issued (xsd:date) | the lexical form |
| isDefinedBy | rdfs:isDefinedBy | the IRI, always the namespace |
| rdfTypeList | rdf:type | JSON string, the IRIs sorted (graph-contract LIST_NAME_RULE_EXEMPTION_BY_NAME) |
| crossRefs | any IRI-valued statement to ANOTHER vocabulary | JSON `[{ raw, locator }]`: raw the object IRI, locator the predicate IRI, both verbatim (84) |
| sourceErratum | | the declared errata on the term (README_ERRATA.md): only `format`, `E1` |

## Edges

| edge | source predicate | count |
|---|---|---|
| SUBPROPERTY_OF | rdfs:subPropertyOf to a dcterms term | 35 (the other 46 go to `/elements/1.1/` and are crossRefs) |
| SUBCLASS_OF | rdfs:subClassOf to a dcterms term | 8 (the other 1, AgentClass ⊂ rdfs:Class, is a crossRef) |
| REFERENCES | dcam:rangeIncludes, dcam:domainIncludes to a dcterms term; `locator` = the predicate IRI | 26 (25 + 1; E1 is not an edge) |

Every edge carries `provenanceTier: 'structural'`. The forge relates no node to another standard (FBB-001).

## The namespace node's three statements are NOT carried

DCMI describes the namespace node itself with three statements:

```
<http://purl.org/dc/terms/> <http://purl.org/dc/terms/title> "DCMI Metadata Terms - other"@en .
<http://purl.org/dc/terms/> <http://purl.org/dc/terms/publisher> <http://purl.org/dc/aboutdcmi#DCMI> .
<http://purl.org/dc/terms/> <http://purl.org/dc/terms/modified> "2012-06-14"^^<http://www.w3.org/2001/XMLSchema#date> .
```

The forge framework builds the root itself and refuses any extra root property unless a migration allowance names it, and a forge
outside `MIGRATING_BUNDLE_LIST` declares no allowance (`lib/forge-framework/rootNode.js`, `forgeDeclarationContract.js`). So the root
cannot carry them. They are declared OMITTED in the round trip (kind `namespaceNodeStatement`; DECOROUS_INKWELL ruling B,
2026-12-03), and any OTHER statement about the namespace node is refused by name. `dcterms:modified` is also why the version is not
read from the file: 2012-06-14 is the namespace's last term change; the release is 2020-01-20 (standardSourceLocation).

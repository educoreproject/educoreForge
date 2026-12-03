# Errata: DCMI Metadata Terms, snapshot 01 (`dublin_core_terms.nt`, 2020-01-20)

Each erratum is pinned in `lib/dctermsSourceProfile.json` `erratumList` to its EXACT triple. The walk refuses by name a snapshot that
no longer states a declared erratum exactly once, and refuses any other dangling native target, so a new snapshot re-measures this
list rather than inheriting it. Nothing is guessed and nothing is minted.

## E1: `dcterms:format dcam:rangeIncludes dcterms:Extent`, a term DCMI defines nowhere

- **The triple** (line 437): `<http://purl.org/dc/terms/format> <http://purl.org/dc/dcam/rangeIncludes> <http://purl.org/dc/terms/Extent> .`
- **The defect** (measured 2026-12-03): `http://purl.org/dc/terms/Extent` is the subject of no triple in the `.nt`, `.ttl` or `.rdf`. The
  only "Extent" in those files is the class `MediaTypeOrExtent` and the label of the property `extent`. The specification page lists
  `http://purl.org/dc/terms/Extent` under format's "Range Includes" but has no entry for it, and `http://purl.org/dc/terms/Extent`
  merely redirects to the whole `.ttl`. It is the ONLY object in the namespace that names no term.
- **What the forge does:** no edge, no node. The `format` node carries `sourceErratum: "E1"`. The round trip declares the triple
  OMITTED (kind `sourceErratum`, its text verbatim), so the round-trip domain is 696 of 700 triples. DCMI may have meant
  `MediaTypeOrExtent` or `SizeOrDuration`; the forge does not choose (DECOROUS_INKWELL ruling A, 2026-12-03).

## Not a defect: the namespace node's three statements

`dcterms:title`, `dcterms:publisher` and `dcterms:modified` on `http://purl.org/dc/terms/` are omitted because a new forge's root carries
no extra property (README_identityRules.md). A FOLLOW-UP, not a defect: a future framework allowance for this bundle could carry them on
the root and shrink the omission list to E1 alone.

## For a letter to DCMI (the publisher)

1. **E1.** `dcterms:format` lists `dcterms:Extent` in its `dcam:rangeIncludes` (the `.nt`, `.ttl`, `.rdf` and the specification page),
   but the namespace defines no term `Extent`. Is the intended range `dcterms:MediaTypeOrExtent`, `dcterms:SizeOrDuration`, or a
   class still to be defined?

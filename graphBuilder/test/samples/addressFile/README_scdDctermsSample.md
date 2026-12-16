# scdDctermsSample.sqlite: the shared sample address file

A published address file, in the format the educore website reads, holding one small manifest. educore copies it and
tests that it reads it; graphBuilder's own test (`toolLib/publishing/test/test-sampleAddressFile.js`) checks it is still
in the format.

- Manifest `a2f288fe14fce3cb660ed21f7438dd7a698c6e188373794b70819230204345a5`, label `scd-dcterms-sample`, status Candidate.
- Members: the SCD base block (`b04c0d3b…`), the DC Terms base block (`b7154e35…`), and the declared bridge between them
  (`9e09e6b9…`, DC Terms to SCD, exact). All three are members of f7532ad5.
- 216 elements, 216 vectors, 26 declared correspondences, 1 decision block, 409 links. One agent, the publisher.
- It has **no hub cards and no answer edges**: neither standard is a hub. Anything the website does with hubs is not
  exercised by this file.

**Made by** `-publish` on pub/a (commit in the DEVLOG) into an empty file holding only the publisher agent. The old
program's `-publishManifest`, run on the same manifest into its own empty file, gives the same rows:
`checkPublishedManifest` both ways, 503 rows, 0 differences.

## Licences of what it carries

- **IEEE 1484.20.3 Shareable Competency Definitions (SCD)**, open-source working draft, IEEE LTSC scd-staging at commit
  `439f092f`. Apache License 2.0; see `standardLib/scd/sourceFiles/01/LICENSE`, `AUTHORS.md` and `README_PROVENANCE.md`.
  That provenance file records critique pass 1's question F10: whether the Apache grant covers the standard's text
  itself (the definitions in this file are that text). **Settled by TQ's ruling of 2026-12-16:** he allowed SCD's
  downloads in answer to a question that named this doubt; the downloads tool's licence-hold rules row records it.
- **DCMI Metadata Terms**, issued 2020-01-20, Dublin Core Metadata Initiative. Creative Commons Attribution 4.0
  International, https://creativecommons.org/licenses/by/4.0/ ; see `standardLib/dcterms/sourceFiles/01/NOTICE`.
  Changes: the terms are reshaped into graph rows and vectors; their text is not changed.

# syntheticHubSample.sqlite: the synthetic sample address file

**Everything in it is made up.** A made-up hub (ToyTarget, meanings under `https://w3id.org/EDUcore/ToyHub/hub/1/`) with
five cards (Lamp Name, Lamp Size, Door Name, Door Size, Sky Colour), and a made-up standard (ToySource: Door, Ghost, Lamp,
Sky) judged to it by a stand-in judge that answers from a table. It is nobody's standard, so it has no licence question.
Its vectors are not embeddings: each is a few hand-set numbers, zero-padded to 1,024.

It exists so educore's reader test reaches the hub paths the openly licensed sample (`scdDctermsSample.sqlite`) can't:
any real hub's block brings all of its cards (CEDS 117,839), far too many for a sample.

- Manifest `c77ec81d9eadb97924f842056077c14d077b828cbc707d7865cd64457141dc4e`, label `synthetic-hub-sample`, status Candidate.
- Members: ToySource's base block, ToyTarget's base block (with the hub definition and the cards), the judged bridge
  (Lamp exactMatch Lamp Name, Door broadMatch Door Size, Sky none, Ghost orphan) and the stated bridge (Door sameAs
  ToyTarget's door, Sky sameAs the Sky Colour card).
- Rows: 5 hub cards, 3 answer edges (two judged, one stated), 1 declared correspondence, 6 assertions, 2 abstention records,
  13 elements, 9 vectors, 2 decision blocks. One agent, the publisher. About 400 KB.
- Empty, as in every publish of a manifest: the four mapping-layer tables (`layerVersions`, `layerStatusChanges`,
  `derivedLayerVersionCounts`, `derivedCuratedAssertionIds`). Publishing manifests does not write them (the plan's decision 2).

**Made by** the real store, bridge tool and publishing tool:

    node devTools/prepareDatabase/makeSyntheticSampleAddressFile.js --addressFilePath=NEW --agentsFromFilePath=<a file holding the publisher's agent row>

`devTools/test/test-makeSyntheticSampleAddressFile.js` makes it again on every suite run and compares every row with this
copy (`checkPublishedManifest`, both ways). The only difference it allows is the time the store saved the manifest, inside
`manifestRecordJson`. If the forge's, bridge's or publishing's output moves, that test fails and this file must be made again.

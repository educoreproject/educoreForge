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
  13 elements, 9 vectors, 2 decision blocks (3 with the layer's). Three agents, the publisher, the
  table judge and the rater. About 400 KB.
- The table judge's layer version, which `-publish` records (layer `tableJudge-cfg-5b87377a7ee7`, version
  `synthetic-hub-sample`, Candidate): the judged bridge's one decision block, 2 count rows. The stated bridge's block is
  authored (judgeKind none), so it is in no judge's version.
- A made-up person's mapping set, published with `-publishLayer` as layer `toy-rater` version `r1` (Candidate): Lamp
  exactMatch Lamp Name, Door closeMatch Door Size, Ghost no match. One pair, so one decision block (the whole set and its
  pair block are the same bytes). It brings the person agent `https://w3id.org/EDUcore/agent/toyRater`, 2 count rows and 3
  curated addresses, so every layer table the website reads has rows.

**Made by** the real store, bridge tool and publishing tool:

    node devTools/prepareDatabase/makeSyntheticSampleAddressFile.js --addressFilePath=NEW --agentsFromFilePath=<a file holding the publisher's agent row> --sssomProgram=<sssom-py>

Make the committed copy with the real sssom-py (it caught a missing `curie_map` in the toy set). The tests make it again with a
stand-in (`devTools/test/lib/writeSssomStandIn.js`), since the rows don't depend on sssom-py's verdict and the suite needs no
Python. The layer version's `sssomPath` is a temporary folder and differs every time; the tests leave it out.

`devTools/test/test-makeSyntheticSampleAddressFile.js` makes it again on every suite run and compares every row with this
copy (`checkPublishedManifest -manifestRowsOnly` and `checkPublishedLayer -layerRowsOnly`, both ways, and every table the same
size). The only differences it allows are the time the store saved the manifest, inside `manifestRecordJson`, and the layer
version's time of publishing and `sssomPath`. If the forge's, bridge's or publishing's output moves, that test fails and this file must be made again.

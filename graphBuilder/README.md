# graphBuilder

Education data standards come as spreadsheets, web-service descriptions, schemas and ontologies. graphBuilder reads the publisher's own files and makes Neo4j graphs of them, with links between elements of different standards that mean the same or nearly the same. It can also prove that a graph is complete: it writes the publisher's statements again from the graph and compares them with the source.

## The picture

```
 standardLib/<standard>          two forged standards
 the publisher's files           search, question, judge
        |                               |
        v                               v
     forge                           bridge
 one standard -> a block         links between two -> a block
        |                               |
        +---------------+---------------+
                        v
      the database: blocks, manifests, every paid answer
                        |
                        v
 manifestEditor  a manifest: the list of blocks that make one graph
                        |
                        v
 replay          a Neo4j graph in Docker, named DEV_...
                        |
                        v
 promotion       four checks, then a new name: GOLD_..., DEMO_...
```

- A **recipe** is a small JSON file that names the standards to forge and the pairs to bridge.
- A **block** is the text of one standard, or of the links between two. Its ID is the checksum of that text, so the same source always gives the same ID.
- A **hub** is a standard that others are linked to. CEDS and CTDL are hubs.

## Set it up

You need a Mac, Node 24 and Docker. A copy of an existing working database saves you money, because everything in it is already paid for. If you know whoever keeps one, ask for the folder with its `graphBuilderSettings.ini`.

1. Get the libraries.

   In a new worktree of a repository that is already set up, this also brings the publishers' files that can't be in public, and checks them all:

   ```
   graphBuilder/devTools/prepareWorktree.sh
   ```

   In a fresh clone:

   ```
   cd graphBuilder
   npm ci
   ```

   Then 11 of the 31 standards lack their publisher's files, which licences keep out of this repository. The other 20 work. For a standard that lacks them, `standardLib/<standard>/sourceFiles/<number>/README_PROVENANCE.md` says where to get them.

2. Make your own database. Work in the folder `graphBuilder` from here on. `MINE` is the full path of a new folder.

   From a copy of someone's:

   ```
   node devTools/prepareDatabase/copyDatabase.js --settingsFilePath=THEIRS/graphBuilderSettings.ini --newFolder=MINE
   ```

   Or an empty one:

   ```
   node devTools/prepareDatabase/makeEmptyDatabase.js --newFolder=MINE
   ```

   Then, either way:

   ```
   export GRAPHBUILDER_SETTINGS=MINE/graphBuilderSettings.ini
   ```

   The new settings file already names the new database. Every setting must be there; `frameworkLib/router/settingsTable.json` lists them.

Nothing is bought unless you add `--spendLimit=N`, in dollars. Only then do you need the keys: `VOYAGE_API_KEY` for embeddings and `JEV_API_KEY` for the judge, as environment variables.

With an empty database, the first forge of each standard buys its embeddings, once. Without a `--spendLimit` it stops and says what they would cost at most: $0.000286 for the standard below.

## Three commands

**What is there?**

```
./graphBuilder -list
```

With a copied database (an empty one has 0 of each):

```
blockList: 185
    schemaBlockRefId  subject                        createdAt
    c3f024e9          educoredmeontology@0_4_base    2026-12-12 22:13:45
    ...
```

The manifests and the graphs follow. The first eight characters of an ID are enough in any command.

**Make a graph of one standard.** Save this as `MINE/firstRecipe.json`:

```json
{
	"recipeName": "myFirstGraph",
	"description": "DC Terms by itself",
	"standardList": ["dcterms"],
	"bridgeList": []
}
```

```
./graphBuilder MINE/firstRecipe.json -replay
```

With an empty database, add `--spendLimit=0.01`.

After about a minute:

```
manifestId: b6be33f5
...
spend:
    spendLimit: 0
    spentDollars: 0
graph:
    graphName: DEV_myFirstGraph
    boltUrl: bolt://127.0.0.1:7817
    browserUrl: http://127.0.0.1:7818
    nodeCount: 99
    edgeCount: 167
    leftOutCount: 0
```

The ports may differ. The graph's password is in its container: `docker inspect DEV_myFirstGraph`, at `NEO4J_AUTH`.

**Take it away again.**

```
./graphBuilder -tearDownGraph --graphName=DEV_myFirstGraph
```

```
graphName: DEV_myFirstGraph
removed: true
```

`./graphBuilder -help` has the rest. Where several people share one Docker, start a graph through `devTools/withDockerLease.sh`; its first lines say how.

## Test it

```
npm test
```

```
...
155 test files, 0 failed
```

The number grows. It takes ten seconds and needs no database, no Docker and no publisher's files. `node test/runAllTests.js dcterms` runs only the tests with `dcterms` in their path.

The small tests check parts. The bench tests in `devTools/benchTests` check real standards against the blocks of the last gold graph, and the first lines of each say how to run it. They need a copied database, because the gold's blocks are in it. Begin with this one, which rebuilds the publisher's source:

```
node --max-old-space-size=14000 devTools/benchTests/rebuildOne.js --standardKey=dcterms --databaseFilePath=MINE/graphBuilderSupport.sqlite
```

```
clean  dcterms  896 source  892 graph  4 left out  0 lost  0 invented
```

## Where everything lives

| Folder | What is in it |
|:---|:---|
| `toolLib` | the five tools: `forge`, `bridge`, `manifestEditor`, `replay`, `promotion` |
| `standardLib` | one folder for each standard: the publisher's files, `forge.js` to read them, `bridge.js` for its links, `promotion.js` to compare |
| `pluginLib` | what several standards share, such as `families/openapi` |
| `searchLib`, `questionLib`, `judgeLib` | how `bridge` finds candidates, words the question, and asks the judge |
| `frameworkLib` | commands and settings (`router`), the database (`stores`), Neo4j (`graphAccess`), the checks on every block and graph (`validators`), loading plugins (`pluginCaller`), the spend limit (`spendGuard`) |
| `devTools` | setting up, bench tests, and the list of the gold's blocks (`gold`) |
| `test` | the test runner, and what the small tests share. The tests themselves are in a `test` folder beside what they test |

**To change how one standard is read**, look only in its folder in `standardLib`. No tool knows a standard's name.

The specification and the full drawing (`build/flowchart/flowchart.html`) are in the project's notes, not in this repository: `system/management/zNotesPlansDocs/graphBuilderRewrite-121626`.

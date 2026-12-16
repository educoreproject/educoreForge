# The old graphBuilder: superseded

On 2026-12-16 TQ ruled that the new graphBuilder, in `../graphBuilder/`, replaces this one. The new program forges, bridges, writes manifests, makes graphs and promotes them. Start there: `../graphBuilder/README.md`.

This folder stays for now because two jobs have no home in the new program yet:

- **Publishing a manifest** (`-publishManifest`, `-appendManifestStatus`, the address file `uriContract.sqlite`). It works on the new program's database: tried on copies, 2026-12-16.
- **Making the download files** for a graph (`apps/graph-builder/tools/downloadArtifacts.js`).

Don't make graphs, blocks or bridges here any more. When those two jobs have moved, this folder goes.

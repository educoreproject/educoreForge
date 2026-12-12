#!/bin/bash
# fakeQueryScript.sh -- a stand-in for demoQ.sh in tests: same calling form (one Cypher argument), canned Neo4j HTTP JSON.
exec node "$(dirname "$0")/fakeQueryAnswer.js" "$1"

#!/bin/bash
# usage: demoQ.sh 'CYPHER'   -- read-only query against DEMO_currentAll_261206 via its HTTP port on the educore server
q="$1"
body=$(jq -nc --arg q "$q" '{statements:[{statement:$q}]}')
printf '%s' "$body" | ssh educore 'pw=$(docker inspect DEMO_currentAll_261206 --format "{{range .Config.Env}}{{println .}}{{end}}" | sed -n "s#^NEO4J_AUTH=neo4j/##p"); curl -s -m 120 -u "neo4j:$pw" -H "Content-Type: application/json" -H "Access-Mode: READ" --data-binary @- http://127.0.0.1:7727/db/neo4j/tx/commit'

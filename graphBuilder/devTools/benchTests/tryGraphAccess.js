'use strict';

// Tries graphAccess on ten nodes typed by hand. Run it through withDockerLease.sh, with 4 GiB: for a
// moment there are two graphs.
//
//     devTools/withDockerLease.sh --memoryGiB=4 --label=tryGraphAccess -- node devTools/benchTests/tryGraphAccess.js

const assert = require('assert');
const { spawn } = require('child_process');
const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const makeGraphAccess = require('../../frameworkLib/graphAccess/graphAccess');
const graphSettings = require('../../frameworkLib/graphAccess/test/graphSettings.json');
const tenNodes = require('./lib/tenNodes');

const graphAccess = makeGraphAccess({ settings: { graph: graphSettings } });
const nameStart = `DEV_gb_tryGraphAccess_${process.pid}`;
const graphName = `${nameStart}_a`;
const secondGraphName = `${nameStart}_b`;
const killedGraphName = `${nameStart}_killed`;

const startedAt = Date.now();
const say = (text) => console.error(`${((Date.now() - startedAt) / 1000).toFixed(1)} s  ${text}`);
const byStableId = (nodeList) => [...nodeList].sort((a, b) => (a.stableId < b.stableId ? -1 : 1));
const asSortedText = (edgeList) =>
	edgeList.map(({ propertyByName, ...edge }) => JSON.stringify([
		edge.edgeType, edge.fromStableId, edge.toStableId, edge.fromSourceName, edge.toSourceName,
		Object.keys(propertyByName).sort().map((oneName) => [oneName, propertyByName[oneName]]),
	])).sort();
const withoutRef = ({ embeddingRef, ...node }) => node;

// --------------------------------------------------
// THE PROGRAM THAT IS KILLED: this file again, with a name

if (process.argv[2]) {
	const request = { graphName: process.argv[2], manifestId: 'none' };
	graphAccess.createGraph(request, (err) => {
		// trying the name again must not make it forget the first
		graphAccess.createGraph(request, (secondErr) => {
			console.log(err || secondErr);
			setInterval(() => {}, 1000);
		});
	});
	return;
}

const taskList = new taskListPlus();
const addStep = (stepName, work) => {
	taskList.push((args, next) => {
		work(args, (err, result) => {
			if (!err) {
				say(stepName);
			}
			next(err && `${stepName}: ${err}`, { ...args, ...result });
		});
	});
};

// --------------------------------------------------
// TWO AT ONCE

addStep('two graphs at once, with different ports', (args, next) => {
	const handleByName = {};
	const oneIsMade = (err, graphHandle) => {
		if (err) {
			next(err);
			return;
		}
		handleByName[graphHandle.graphName] = graphHandle;
		if (Object.keys(handleByName).length === 2) {
			const graphHandle = handleByName[graphName];
			const secondHandle = handleByName[secondGraphName];
			assert.notStrictEqual(graphHandle.boltUrl, secondHandle.boltUrl);
			next('', { graphHandle, secondHandle });
		}
	};
	graphAccess.createGraph({ graphName, manifestId: 'manifestOne' }, oneIsMade);
	graphAccess.createGraph({ graphName: secondGraphName, manifestId: 'manifestTwo' }, oneIsMade);
});

addStep('a name that is in use', (args, next) => {
	graphAccess.createGraph({ graphName, manifestId: 'none' }, (err) => {
		assert.strictEqual(err, 'nameInUse');
		next('');
	});
});

addStep('the list has both, and no password', (args, next) => {
	graphAccess.listGraphs({}, (err, result) => {
		const ours = result.graphList.filter((oneGraph) => oneGraph.graphName.startsWith(nameStart));
		assert.deepStrictEqual(ours.map((oneGraph) => oneGraph.manifestId).sort(), ['manifestOne', 'manifestTwo']);
		assert.ok(!JSON.stringify(result).includes('password'));
		next(err);
	});
});

addStep('a container that is not ours is not found', (args, next) => {
	graphAccess.removeGraph({ graphName: 'aContainerWithoutOurLabel' }, (err) => {
		assert.match(err, /there is no graph aContainerWithoutOurLabel/);
		next('');
	});
});

addStep('the second graph is removed', (args, next) => {
	args.secondHandle.close(() => graphAccess.removeGraph({ graphName: secondGraphName }, next));
});

// --------------------------------------------------
// LOAD

addStep('uniqueness rules', (args, next) => graphAccess.makeConstraints(args, next));

addStep('ten nodes', ({ graphHandle }, next) => {
	const { baseNodeList, layerNodeList, vectorByEmbeddingRef } = tenNodes;
	const nodeList = [...baseNodeList, ...layerNodeList];
	const request = { graphHandle, nodeList, vectorByEmbeddingRef, embeddingModelVersion: 'made-up' };
	graphAccess.loadNodes(request, (err, result) => {
		assert.strictEqual(err, '');
		assert.strictEqual(result.writtenCount, 10);
		next('');
	});
});

addStep('a missing vector and a fraction are errors', ({ graphHandle }, next) => {
	const { baseNodeList } = tenNodes;
	const missing = { graphHandle, nodeList: baseNodeList, vectorByEmbeddingRef: new Map() };
	graphAccess.loadNodes(missing, (missingErr) => {
		assert.match(missingErr, /tiny:Person: its vector vectorOne is missing/);
		const broken = { ...baseNodeList[0], propertyByName: { depth: 1.5 } };
		graphAccess.loadNodes({ graphHandle, nodeList: [broken] }, (fractionErr) => {
			assert.match(fractionErr, /tiny:root: depth must be a whole number/);
			next('');
		});
	});
});

addStep('edges: one that repeats, and one with a missing end', ({ graphHandle }, next) => {
	const { baseEdgeList, layerEdgeList, sameEdgeAgain, edgeWithMissingEnd } = tenNodes;
	const edgeList = [...baseEdgeList, ...layerEdgeList, sameEdgeAgain, edgeWithMissingEnd];
	graphAccess.loadEdges({ graphHandle, edgeList }, (err, result) => {
		assert.strictEqual(err, '');
		assert.strictEqual(result.writtenCount, 8);
		assert.deepStrictEqual(result.leftOutList, [
			{ edgeType: 'HAS_PROPERTY', fromStableId: 'tiny:Person', toStableId: 'tiny:Person.nowhere' },
		]);
		next('');
	});
});

// --------------------------------------------------
// READ BACK

addStep('the standard reads back the same', ({ graphHandle }, next) => {
	graphAccess.readStandard({ graphHandle, sourceName: 'Tiny' }, (err, result) => {
		assert.strictEqual(err, '');
		assert.deepStrictEqual(result.nodeList, byStableId(tenNodes.baseNodeList.map(withoutRef)));
		assert.deepStrictEqual(asSortedText(result.edgeList), asSortedText(tenNodes.baseEdgeList));
		next('');
	});
});

addStep('so does one layer', ({ graphHandle }, next) => {
	graphAccess.readStandard({ graphHandle, sourceName: 'Tiny', layerKey: 'notes' }, (err, result) => {
		assert.strictEqual(err, '');
		assert.deepStrictEqual(result.nodeList, [tenNodes.layerNodeList[0]]);
		assert.deepStrictEqual(asSortedText(result.edgeList), asSortedText(tenNodes.layerEdgeList));
		assert.deepStrictEqual([...result.endpointByStableId.keys()], ['tiny:Person']);
		next('');
	});
});

addStep('types: integer, decimal, text, list, and each vector in its own property', ({ graphHandle }, next) => {
	const cypher = `
		MATCH (person:ForgedNode {stableId: 'tiny:Person'}), (first:ForgedNode {stableId: 'tiny:Person.first'}),
			(kind:ForgedNode {stableId: 'tiny:School.kind'}), (text:ForgedNode {stableId: 'tiny:text'}),
			(first)-[r:REFERENCES {via: 'one'}]->(), (person)-[p:HAS_PROPERTY]->(first)
		RETURN valueType(person.depth) AS depth, valueType(person.weight) AS weight, valueType(kind.maxLength) AS maxLength,
			valueType(first.sourceFiles) AS sourceFiles, valueType(p.sequence) AS edgeSequence, person._id AS _id,
			person.embedding AS embedding, text.textEmbedding AS textEmbedding, text.embedding AS wrongOne,
			person.embeddingModelVersion AS embeddingModelVersion, first.embeddingModelVersion AS noVersion`;
	graphHandle.runQuery({ cypher, readOnly: true }, (err, result) => {
		assert.strictEqual(err, '');
		assert.deepStrictEqual(result.rowList, [{
			depth: 'INTEGER NOT NULL', weight: 'FLOAT NOT NULL', maxLength: 'STRING NOT NULL',
			sourceFiles: 'LIST<STRING NOT NULL> NOT NULL', edgeSequence: 'INTEGER NOT NULL', _id: 'tiny:Person',
			embedding: tenNodes.vectorByName.vectorOne, textEmbedding: tenNodes.vectorByName.vectorTwo, wrongOne: null,
			embeddingModelVersion: 'made-up', noVersion: null,
		}]);
		next('');
	});
});

addStep('a read-only query cannot write', ({ graphHandle }, next) => {
	graphHandle.runQuery({ cypher: 'CREATE (n:Wrong)', readOnly: true }, (err) => {
		assert.match(err, /read access mode/i);
		next('');
	});
});

// --------------------------------------------------
// INDEXES

addStep('the search indexes, made, found and dropped', ({ graphHandle }, next) => {
	const { embeddingDims } = tenNodes;
	const cypher = 'SHOW INDEXES YIELD name, type, state, options WHERE type <> \'LOOKUP\' RETURN name, state, options.indexConfig[\'fulltext.analyzer\'] AS analyzer ORDER BY name';
	graphAccess.makeSearchIndexes({ graphHandle, graphName, embeddingDims }, (err, made) => {
		assert.strictEqual(err, '');
		assert.deepStrictEqual(made.indexNameList, [`${graphName}_vector`, `${graphName}_embedText_vector`, `${graphName}_fulltext`]);
		graphHandle.runQuery({ cypher }, (showErr, shown) => {
			assert.deepStrictEqual(shown.rowList.map((oneRow) => oneRow.name), [
				...[`${graphName}_embedText_vector`, `${graphName}_fulltext`, `${graphName}_vector`],
				...['forgedNodeStableIdUnique', 'hubDefinitionNameUnique', 'hubReferenceAddressUnique'],
			]);
			assert.ok(shown.rowList.every((oneRow) => oneRow.state === 'ONLINE'));
			assert.strictEqual(shown.rowList[1].analyzer, 'standard');
			graphAccess.dropSearchIndexes({ graphHandle }, (dropErr) => {
				assert.strictEqual(dropErr, '');
				graphHandle.runQuery({ cypher }, (againErr, left) => {
					assert.strictEqual(left.rowList.length, 3);
					next(againErr);
				});
			});
		});
	});
});

// --------------------------------------------------
// KEEP, STOP, RENAME, OPEN, REMOVE

addStep('a stopped graph is started when it is opened, under its new name', ({ graphHandle }, next) => {
	const newGraphName = `${graphName}_renamed`;
	graphAccess.keepGraph({ graphHandle }, () => {
		graphHandle.close(() => {
			graphAccess.stopGraph({ graphName }, (stopErr) => {
				assert.ok(!stopErr, stopErr);
				graphAccess.renameGraph({ graphName, newGraphName }, (renameErr) => {
					assert.ok(!renameErr, renameErr);
					graphAccess.openGraph({ graphName: newGraphName }, (openErr, opened) => {
						assert.ok(!openErr, openErr);
						assert.strictEqual(opened.wasStopped, true);
						opened.close(() => graphAccess.removeGraph({ graphName: newGraphName }, next));
					});
				});
			});
		});
	});
});

// --------------------------------------------------
// KILLED

addStep('a killed program leaves no graph', (args, next) => {
	const child = spawn(process.execPath, [__filename, killedGraphName], { stdio: ['ignore', 'pipe', 'inherit'] });
	child.stdout.once('data', (madeText) => {
		assert.strictEqual(String(madeText).trim(), 'nameInUse');
		graphAccess.listGraphs({}, (err, result) => {
			assert.ok(result.graphList.some((oneGraph) => oneGraph.graphName === killedGraphName));
			child.kill('SIGKILL');
			setTimeout(() => {
				graphAccess.listGraphs({}, (listErr, later) => {
					assert.ok(!later.graphList.some((oneGraph) => oneGraph.graphName.startsWith(nameStart)));
					next(listErr);
				});
			}, 5000);
		});
	});
});

pipeRunner(taskList.getList(), {}, (err) => {
	if (err) {
		console.error(err);
		process.exit(1);
	}
	say(`all right, with ${path.basename(__filename)}`);
});

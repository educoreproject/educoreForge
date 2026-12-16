'use strict';

// Makes the nodes and edges of SIF: buildSifGraph({ parsed, graphKit, vocabulary,
// readablePath }) gives { faultList, unresolvedXpathList }.
//
// First it finds what the fields mean together, then it makes the nodes.

const { describePlace } = require('./describePlace');
const { findCodesets } = require('./findCodesets');
const { findElements } = require('./findElements');
const { findQuestions } = require('./findQuestions');
const { findReferences } = require('./findReferences');
const { makeElementNodes } = require('./makeElementNodes');
const { makeSharedNodes } = require('./makeSharedNodes');

// The ID of an object, a container or a field is its kind and its xpath.
const makeStableIdFinder = ({ objectList, containerList }) => {
	const kindByPath = new Map([
		...objectList.map(({ objectPath }) => [objectPath, 'object']),
		...containerList.map(({ containerPath }) => [containerPath, 'container']),
	]);
	return (path) => `sif260928:${kindByPath.get(path) || 'field'}${path}`;
};

const buildSifGraph = ({ parsed, graphKit, vocabulary, readablePath }) => {
	const fieldList = parsed.fieldList.map((field) => ({ ...field, ...describePlace(field) }));

	// --------------------------------------------------
	// FIND

	const { objectList, containerList } = findElements({ fieldList });
	const questionList = findQuestions({ fieldList, readablePath });
	const codesetList = findCodesets({ fieldList });
	const { referenceList, unresolvedXpathList, faultList } = findReferences({
		fieldList,
		tableTitleByRefIdName: parsed.tableTitleByRefIdName,
	});
	const questionRefIdByXpath = new Map(
		questionList.flatMap((question) =>
			question.fieldList.map(({ xpath }) => [xpath, question.carriedProperties.questionRefId]),
		),
	);

	// --------------------------------------------------
	// MAKE

	const stableIdOfPath = makeStableIdFinder({ objectList, containerList });
	makeElementNodes({ objectList, containerList, fieldList, questionRefIdByXpath, stableIdOfPath, graphKit, vocabulary });
	makeSharedNodes({ questionList, codesetList, stableIdOfPath, graphKit, vocabulary });

	referenceList.forEach(({ xpath, objectPath, resolvedThrough }) =>
		graphKit.addEdge({
			edgeType: 'REFERENCES_OBJECT',
			fromStableId: stableIdOfPath(xpath),
			toStableId: stableIdOfPath(objectPath),
			edgeProperties: { resolvedThrough },
			origin: xpath,
		}),
	);

	return { faultList, unresolvedXpathList };
};

module.exports = { buildSifGraph };

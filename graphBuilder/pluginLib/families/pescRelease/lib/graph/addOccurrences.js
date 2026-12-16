'use strict';

// One node for each place an element can stand, below the node of the element it stands in.

const readablePath = require('../../../../names/readablePath');
const { sectionPathFor } = require('./describePaths');

const addOccurrences = ({ occurrenceList, writer }) => {
	occurrenceList.forEach((occurrence) => {
		const { idInRelease, declarationId, parentId, nameList, reachableVia, xsiTypeName } = occurrence;
		const contextPath = nameList.join('/');
		writer.addNode({
			nodeKind: 'occurrence',
			idInRelease,
			name: nameList.at(-1),
			parentId,
			path: contextPath,
			properties: {
				contextPath,
				contextText: readablePath({ nameList }),
				sectionPath: sectionPathFor({ nameList }),
				documentDepth: nameList.length - 1,
				reachableVia,
				xsiTypeName,
			},
		});
		writer.addEdge({ edgeType: 'HAS_INSTANCE', fromId: declarationId, toId: idInRelease });
		writer.addEdge({ edgeType: 'HAS_CHILD', fromId: parentId, toId: idInRelease });
	});
};

module.exports = { addOccurrences };

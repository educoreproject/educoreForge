'use strict';

// Makes one node for each term, all of them under the root, and an edge for each link between terms.
// The root stands for the namespace itself, whose own few statements aren't carried.

const makeReadTerm = require('./readTerm');

const makeWalk = ({ vocabulary, termProfile }) => {
	const { namespaceIri, namespacePredicateIriList, knownMistakeList } = termProfile;
	const { readTerm } = makeReadTerm({ termProfile });

	const walkTerm = ({ subjectIri, term, graphKit }) => {
		const { role, perStandardLabel, propertyByName, linkList } = term;
		const { description, ...carriedProperties } = propertyByName;
		const name = subjectIri.slice(namespaceIri.length);

		graphKit.makeNode({
			role,
			perStandardLabel,
			stableId: subjectIri,
			name,
			description,
			structural: { parentId: graphKit.rootStableId, path: name },
			carriedProperties,
			origin: subjectIri,
		});
		graphKit.addEdge({
			edgeType: vocabulary.rootEdgeTypeFor({ role }),
			fromStableId: graphKit.rootStableId,
			toStableId: subjectIri,
			origin: subjectIri,
		});
		linkList.forEach(({ edgeType, toIri, edgeProperties }) =>
			graphKit.addEdge({ edgeType, fromStableId: subjectIri, toStableId: toIri, edgeProperties, origin: subjectIri }),
		);
	};

	const walkTerms = ({ statementListBySubjectIri, graphKit }) => {
		const { [namespaceIri]: namespaceStatementList = [], ...statementListByTermIri } = statementListBySubjectIri;
		const termList = Object.keys(statementListByTermIri)
			.sort()
			.map((subjectIri) => ({
				subjectIri,
				term: readTerm({ subjectIri, statementList: statementListByTermIri[subjectIri] }),
			}));

		const metMistakeIdList = termList.flatMap(({ term }) => term.mistakeIdList);
		const faultList = [
			...namespaceStatementList
				.filter(({ predicateIri }) => !namespacePredicateIriList.includes(predicateIri))
				.map(({ predicateIri, lineNumber }) => `line ${lineNumber}: ${predicateIri} of the namespace isn't in the profile`),
			...termList.flatMap(({ term }) => term.faultList),
			...knownMistakeList
				.filter(({ mistakeId }) => !metMistakeIdList.includes(mistakeId))
				.map(({ mistakeId }) => `the known mistake ${mistakeId} isn't in the source any more`),
		];
		if (faultList.length === 0) {
			termList.forEach(({ subjectIri, term }) => walkTerm({ subjectIri, term, graphKit }));
		}
		return { faultList };
	};

	return { walkTerms };
};

module.exports = makeWalk;

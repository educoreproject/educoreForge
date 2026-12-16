'use strict';

// Makes the nodes and edges of the Ed-Fi model: buildEdfiGraph({ parsed, graphKit, vocabulary })
// gives { faultList, misnamedMemberList }.
//
// All constructs come first, then what belongs to each, then the edges between them.

const constructTypeFacts = require('./constructTypes.json');
const { addConstructEdges } = require('./addConstructEdges');
const { stableIdOfConstruct, placeOf } = require('./constructIdentity');
const { makeConstructFinder } = require('./makeConstructFinder');
const { makeConstructNode } = require('./makeConstructNode');
const { makeOptionValueNodes } = require('./makeOptionValueNodes');
const { makePropertyNodes } = require('./makePropertyNodes');

const buildEdfiGraph = ({ parsed, graphKit, vocabulary }) => {
	const { constructList, codeValueListByDescriptorName } = parsed;
	const constructFinder = makeConstructFinder({ constructList });

	constructList.forEach((construct) => makeConstructNode({ construct, graphKit, vocabulary }));

	constructList.forEach((construct) => {
		const codeValueList =
			construct.constructType === 'descriptor' ? codeValueListByDescriptorName[construct.constructName] : undefined;
		makePropertyNodes({ construct, graphKit, constructFinder });
		makeOptionValueNodes({ construct, codeValueList, graphKit });
	});

	constructList.forEach((construct) => addConstructEdges({ construct, graphKit, constructFinder }));

	// --------------------------------------------------
	// WHAT NOTHING LEADS TO

	const usedStableIdSet = constructFinder.foundStableIdSet;
	constructList
		.filter(({ constructType }) => constructTypeFacts[constructType].role === 'DmeOptionSet')
		.filter((construct) => !usedStableIdSet.has(stableIdOfConstruct(construct)))
		.forEach((construct) =>
			graphKit.addEdge({
				edgeType: vocabulary.rootEdgeTypeFor({ role: 'DmeOptionSet' }),
				fromStableId: graphKit.rootStableId,
				toStableId: stableIdOfConstruct(construct),
				origin: placeOf(construct),
			}),
		);

	const strayFaultList = Object.entries(codeValueListByDescriptorName)
		.filter(
			([descriptorName]) =>
				!constructList.some((construct) => construct.constructType === 'descriptor' && construct.constructName === descriptorName),
		)
		.map(([descriptorName, [codeValue]]) => `${codeValue.sourceFileRelativePath}: the model has no descriptor ${descriptorName}`);

	return {
		faultList: [...constructFinder.faultList, ...strayFaultList],
		misnamedMemberList: constructFinder.misnamedMemberList,
	};
};

module.exports = { buildEdfiGraph };

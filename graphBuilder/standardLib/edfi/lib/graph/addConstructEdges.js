'use strict';

// Adds the edges from one construct to others: to the one it is based on, the one it extends, the
// domain it is part of, and the members it lists.

const constructTypeFacts = require('./constructTypes.json');
const { stableIdOfConstruct, placeOf } = require('./constructIdentity');

const addConstructEdges = ({ construct, graphKit, constructFinder }) => {
	const { constructType, baseName, extendeeName, parentDomainName, memberList = [] } = construct;
	const { baseFamily, extendedFamily } = constructTypeFacts[constructType];
	const { findConstruct, findMember } = constructFinder;

	const addEdgeTo = ({ edgeType, toStableId, edgeProperties }) => {
		if (toStableId) {
			const fromStableId = stableIdOfConstruct(construct);
			graphKit.addEdge({ edgeType, fromStableId, toStableId, edgeProperties, origin: placeOf(construct) });
		}
	};

	if (baseName) {
		const toStableId = findConstruct({ family: baseFamily, constructName: baseName, fromConstruct: construct });
		addEdgeTo({ edgeType: 'SUBCLASS_OF', toStableId });
	}
	if (extendeeName) {
		const toStableId = findConstruct({ family: extendedFamily, constructName: extendeeName, fromConstruct: construct });
		addEdgeTo({ edgeType: 'REFERENCES', toStableId });
	}
	if (parentDomainName) {
		const toStableId = findConstruct({ family: 'domain', constructName: parentDomainName, fromConstruct: construct });
		addEdgeTo({ edgeType: 'REFERENCES', toStableId });
	}

	// What is said of a member belongs to its place in this list, so it goes on the edge.
	memberList.forEach(({ referenceType, memberName, memberNamespace, metaEdId, componentKind }) =>
		addEdgeTo({
			edgeType: 'REFERENCES',
			toStableId: findMember({ family: referenceType, constructName: memberName, fromConstruct: construct }),
			edgeProperties: { componentKind, itemMetaEdId: metaEdId, itemNamespaceQualifier: memberNamespace },
		}),
	);
};

module.exports = { addConstructEdges };

'use strict';

// Makes a node for each property of a construct, its edge from the construct, and its edge to the
// construct it refers to, if it does.

const { referenceByPropertyType } = require('./references.json');
const { stableIdOfConstruct, placeOf } = require('./constructIdentity');

// In Ed-Fi's own files a property used in a role has the role's name before its own: BirthCity is
// the property City in the role Birth. When both names are the same it is written once.
const nameOfProperty = ({ sharedPropertyName, propertyName, sharedTypeName, roleNameName = '' }) => {
	const baseName = sharedPropertyName || propertyName || sharedTypeName;
	return roleNameName === baseName ? baseName : `${roleNameName}${baseName}`;
};

const makePropertyNodes = ({ construct, graphKit, constructFinder }) => {
	const { constructType, constructName, sourceInputName, sourceFileRelativePath, propertyList = [] } = construct;
	const constructStableId = stableIdOfConstruct(construct);

	propertyList.forEach((property) => {
		const { propertyName, documentationText, mergeDirectiveList, ...othersOfProperty } = property;
		const name = nameOfProperty(property);
		const stableId = `edfi:property/${constructType}.${constructName}.${name}`;
		const origin = placeOf({ sourceLineNumber: construct.sourceLineNumber, ...property, sourceFileRelativePath });

		graphKit.makeNode({
			role: 'DmeProperty',
			perStandardLabel: 'EdfiProperty',
			stableId,
			name,
			description: documentationText,
			structural: { parentId: constructStableId, path: `${constructName}.${name}`, owningName: constructName },
			carriedProperties: {
				owningConstructName: constructName,
				owningConstructType: constructType,
				sourceInputName,
				sourceFileRelativePath,
				...othersOfProperty,
				mergeDirectives: mergeDirectiveList && JSON.stringify(mergeDirectiveList),
			},
			origin,
		});
		graphKit.addEdge({ edgeType: 'HAS_PROPERTY', fromStableId: constructStableId, toStableId: stableId, origin });

		const reference = referenceByPropertyType[property.propertyType];
		const targetStableId =
			reference &&
			constructFinder.findConstruct({
				family: reference.family,
				constructName: property.sharedTypeName || propertyName,
				fromConstruct: construct,
			});
		if (targetStableId) {
			graphKit.addEdge({ edgeType: reference.edgeType, fromStableId: stableId, toStableId: targetStableId, origin });
		}
	});
};

module.exports = { makePropertyNodes, nameOfProperty };

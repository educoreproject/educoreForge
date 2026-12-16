'use strict';

const optionSetMaker = require('../makeOptionSet');

// The names of the components a node refers to are also written on it, for a reader.
const referencedNames = ({ referenceList }) => {
	const nameList = [...new Set(referenceList.map(({ component }) => component.schemaName))];
	return nameList.length > 0 ? { referencedSchemaNames: nameList.join(', ') } : {};
};

// The nodes and edges of a document without $ref. `place` is where a thing stands in the source: the component's name, then a
// JSON pointer.
const makeNodeMaker = ({ perStandardLabelByRole, stableIds, componentStableId }) => {
	const makeOptionSet = optionSetMaker({ perStandardLabelByRole, stableIds });

	const makeClass = ({ graphKit, classWork, findings }) => {
		const { stableId, parentStableId, name, place, ownProperties } = classWork;
		const { description, ...carriedProperties } = findings.carriedProperties;

		graphKit.makeNode({
			role: 'DmeClass',
			perStandardLabel: perStandardLabelByRole.DmeClass,
			stableId,
			name,
			description,
			structural: { parentId: parentStableId, path: place },
			carriedProperties: { ...carriedProperties, ...ownProperties, ...referencedNames(findings) },
			origin: place,
		});
	};

	const makeProperty = ({ graphKit, propertyWork, findings }) => {
		const { stableId, classStableId, className, name, place, isRequired } = propertyWork;
		const { description, ...carriedProperties } = findings.carriedProperties;

		graphKit.makeNode({
			role: 'DmeProperty',
			perStandardLabel: perStandardLabelByRole.DmeProperty,
			stableId,
			name,
			description,
			structural: { parentId: classStableId, path: place, owningName: className },
			carriedProperties: { ...carriedProperties, isRequired, ...referencedNames(findings) },
			origin: place,
		});
		graphKit.addEdge({ edgeType: 'HAS_PROPERTY', fromStableId: classStableId, toStableId: stableId, origin: place });
		findings.enumList.forEach(({ enumLocator, memberList }) =>
			makeOptionSet({
				graphKit,
				optionSet: {
					stableId: stableIds.forPart({ ownerStableId: stableId, segmentList: ['enum'] }),
					parentStableId: stableId,
					name,
					path: `${place}${enumLocator}`,
					owningName: className,
					carriedProperties: { enumLocator },
					memberList,
				},
				origin: place,
			})
		);
	};

	const makeCodeList = ({ graphKit, component, ownProperties, findings }) => {
		const { description, ...carriedProperties } = findings.carriedProperties;

		findings.enumList.forEach(({ enumLocator, memberList }) =>
			makeOptionSet({
				graphKit,
				optionSet: {
					stableId: componentStableId(component),
					parentStableId: graphKit.rootStableId,
					name: component.schemaName,
					description,
					path: component.schemaName,
					carriedProperties: { ...carriedProperties, enumLocator, ...ownProperties },
					memberList,
				},
				origin: component.schemaName,
			})
		);
	};

	const makeReference = ({ graphKit, fromStableId, toStableId, link: { referenceConstruct, locator }, origin }) => {
		graphKit.addEdge({
			edgeType: 'REFERENCES',
			fromStableId,
			toStableId,
			edgeProperties: { referenceConstruct, locator },
			origin,
		});
	};

	return { makeClass, makeProperty, makeCodeList, makeReference };
};

module.exports = makeNodeMaker;

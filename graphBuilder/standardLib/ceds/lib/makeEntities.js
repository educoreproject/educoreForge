'use strict';

const labelByKind = { class: 'CedsClass', property: 'CedsProperty', optionSet: 'CedsOptionSet', optionValue: 'CedsOptionValue' };
const roleByKind = { class: 'DmeClass', property: 'DmeProperty', optionSet: 'DmeOptionSet', optionValue: 'DmeOptionValue' };

// Makes the nodes of the classes, properties, option sets and option values, and the edges between them.
const makeEntities = ({ graphKit, standardSource, hubVersion }) => {
	// --------------------------------------------------
	// WHAT A NODE OF EACH KIND SAYS BESIDE ITS NAME

	const describePlace = {
		class: ({ name, cedsId }) => ({ structural: { path: name }, addressProperties: { domainId: cedsId } }),
		optionSet: ({ name, cedsId }) => ({ structural: { path: name }, addressProperties: { rangeOptionSetId: cedsId } }),
		property: ({ name, cedsId, domainList, rangeOptionSet, rangeClass, rangeDatatype, rangeElsewhere }) => {
			const [owner] = domainList;
			const owningName = owner ? owner.name : standardSource;
			return {
				structural: { parentId: owner && owner.iri, path: `${owningName}.${name}`, owningName },
				addressProperties: {
					canonicalKey: cedsId,
					domainId: owner && owner.cedsId,
					rangeOptionSetId: rangeOptionSet && rangeOptionSet.cedsId,
					rangeClassId: rangeClass && rangeClass.cedsId,
					rangeDatatype: rangeElsewhere ? 'unspecified' : rangeDatatype,
					dataType: rangeDatatype,
					foreignRangeRefs: rangeElsewhere,
					...(owner && { allDomainIds: domainList.map((domain) => domain.cedsId), allDomainNames: domainList.map((domain) => domain.name) }),
				},
			};
		},
		optionValue: ({ name, cedsId, scheme }) => ({
			structural: { parentId: scheme.iri, path: `${scheme.name}.${name}`, owningName: scheme.name },
			addressProperties: { canonicalKey: cedsId, rangeOptionSetId: scheme.cedsId },
		}),
	};

	const makeEntityNode = (term) => {
		const { iri, kind, cedsId, identifier, name, description, typeIriList, carriedProperties } = term;
		const { structural, addressProperties } = describePlace[kind](term);
		graphKit.makeNode({
			role: roleByKind[kind],
			perStandardLabel: labelByKind[kind],
			stableId: iri,
			name,
			description,
			structural: { ...structural, parentId: structural.parentId || graphKit.rootStableId },
			carriedProperties: {
				...carriedProperties,
				...(typeIriList.length > 0 && { declaredTypes: typeIriList }),
				cedsId,
				cedsOriginalAnchorPropertyName: 'dc:identifier',
				crossRefs: JSON.stringify([{ system: 'ceds', id: cedsId, raw: identifier, locator: 'dc:identifier' }]),
				hubName: standardSource,
				hubVersion,
				...addressProperties,
			},
			origin: iri,
		});
	};

	// --------------------------------------------------
	// EDGES

	const edgesByKind = {
		class: ({ iri, parentClass }) => [
			[graphKit.rootStableId, 'HAS_CLASS', iri],
			...(parentClass ? [[iri, 'SUBCLASS_OF', parentClass.iri]] : []),
		],
		optionSet: ({ iri, parentClass }) => (parentClass ? [[iri, 'SUBCLASS_OF', parentClass.iri]] : []),
		// Only the first class gets an edge. The others are in allDomainIds.
		property: ({ iri, domainList: [owner], rangeOptionSet, rangeClass }) => [
			[owner ? owner.iri : graphKit.rootStableId, 'HAS_PROPERTY', iri],
			...(rangeOptionSet ? [[iri, 'HAS_OPTION_SET', rangeOptionSet.iri]] : []),
			...(rangeClass ? [[iri, 'REFERENCES', rangeClass.iri]] : []),
		],
		optionValue: ({ iri, scheme }) => [[scheme.iri, 'HAS_VALUE', iri]],
	};

	const makeEntity = (term) => {
		makeEntityNode(term);
		edgesByKind[term.kind](term).forEach(([fromStableId, edgeType, toStableId]) =>
			graphKit.addEdge({ edgeType, fromStableId, toStableId, origin: term.iri })
		);
	};

	return { makeEntity };
};

module.exports = { makeEntities };

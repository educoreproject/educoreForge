'use strict';

// Every name by which a schema file refers to a definition: the types of its elements and attributes,
// the types they derive from, groups and substitution groups. Those inside types without a name too.

const listParticleReferences = ({ contentModelShape }) =>
	contentModelShape === null
		? []
		: contentModelShape.particles.flatMap((particle) => {
				if (particle.groupRef !== undefined) {
					return [{ symbolSpace: 'group', writtenName: particle.groupRef }];
				}
				return particle.compositor === undefined ? [] : listParticleReferences({ contentModelShape: particle });
			});

const listDeclarationReferences = ({ typeAsWritten, anonymousType }) => [
	...(typeAsWritten === null ? [] : [{ symbolSpace: 'type', writtenName: typeAsWritten }]),
	...(anonymousType === null ? [] : listBodyReferences(anonymousType.body)),
];

const listBodyReferences = ({ derivations, elements, attributes, contentModelShape }) => [
	...derivations.map(({ baseAsWritten }) => ({ symbolSpace: 'type', writtenName: baseAsWritten })),
	...elements.flatMap(listDeclarationReferences),
	...attributes.flatMap(listDeclarationReferences),
	...listParticleReferences({ contentModelShape }),
];

const listDefinitionReferences = (definition) => {
	const { content, substitutionGroupAsWritten } = definition;
	return [
		...listDeclarationReferences(definition),
		...(substitutionGroupAsWritten === null ? [] : [{ symbolSpace: 'element', writtenName: substitutionGroupAsWritten }]),
		...(content === null ? [] : listBodyReferences(content)),
	];
};

const listReferences = ({ schemaFile }) =>
	schemaFile.definitions.flatMap(listDefinitionReferences).map((reference) => ({ schemaFile, ...reference }));

module.exports = { listReferences };

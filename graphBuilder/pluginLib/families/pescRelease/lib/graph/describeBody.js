'use strict';

// What a type or a group says of itself. base is the definition it derives from, unless that is one of
// XML Schema's own.

const { textUnlessBlank } = require('./describeDeclaration');
const { listCodes } = require('./addCodes');

const nodeKindsWithContentStyle = ['type', 'anonymousType'];

const jsonUnlessEmpty = (valueByName) => (Object.keys(valueByName).length === 0 ? null : JSON.stringify(valueByName));

const describeDerivation = ({ derivation, schemaFile, resolveReference }) => {
	const { variety, baseAsWritten, facets, documentationValues } = derivation;
	const { typeQName, target } = resolveReference({ schemaFile, writtenName: baseAsWritten, symbolSpace: 'type' }).reference;
	return {
		base: target,
		derivationVariety: variety,
		derivationProperties: {
			baseTypeQName: typeQName,
			derivationVariety: variety,
			facets: jsonUnlessEmpty(facets),
			derivationDocumentationValueList: documentationValues,
		},
	};
};

const describeBody = ({ nodeKind, body, schemaFile, resolveReference }) => {
	const [derivation] = body.derivations;
	const { base, derivationVariety, derivationProperties } = derivation
		? describeDerivation({ derivation, schemaFile, resolveReference })
		: { base: null };
	return {
		base,
		derivationVariety,
		bodyProperties: {
			documentation: textUnlessBlank(body.documentation),
			documentationValueList: body.documentationValues,
			contentModelShape: body.contentModelShape && JSON.stringify(body.contentModelShape),
			...derivationProperties,
			contentStyle: derivation && nodeKindsWithContentStyle.includes(nodeKind) ? derivation.contentStyle : null,
			codeCount: nodeKind === 'codeList' ? listCodes(body).length : null,
		},
	};
};

// The groups a content model names, at any depth.
const listGroupNames = ({ particles }) =>
	particles.flatMap((particle) => {
		if (particle.groupRef !== undefined) {
			return [particle.groupRef];
		}
		return particle.compositor === undefined ? [] : listGroupNames(particle);
	});

module.exports = { describeBody, listGroupNames };

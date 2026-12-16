'use strict';

// Makes a node for each value of a descriptor or an enumeration.
//
// A descriptor's values are in XML files beside the model. An enumeration has them in the model,
// and so has a descriptor with a map type.

const constructTypeFacts = require('./constructTypes.json');
const { stableIdOfConstruct, placeOf } = require('./constructIdentity');

const makeOptionValueNodes = ({ construct, codeValueList = [], graphKit }) => {
	const { constructType, constructName, sourceInputName, sourceFileRelativePath, optionItemList = [] } = construct;

	const makeValueNode = ({ codeValue, description, carriedProperties, origin }) => {
		// Some values end in a space. The name keeps it. An ID can't have it.
		const path = `${constructName}.${codeValue.trim()}`;
		graphKit.addOptionValue({
			optionSetStableId: stableIdOfConstruct(construct),
			optionValueStableId: `edfi:value/${path}`,
			perStandardLabel: 'EdfiOptionValue',
			name: codeValue,
			description,
			path,
			owningName: constructName,
			carriedProperties,
			origin,
		});
	};

	codeValueList.forEach(({ codeValue, description, ...others }) =>
		makeValueNode({
			codeValue,
			description,
			carriedProperties: { valueOrigin: 'descriptorCodeValueXml', ...others },
			origin: others.sourceFileRelativePath,
		}),
	);

	optionItemList.forEach(({ shortDescription, documentationText, metaEdId }) =>
		makeValueNode({
			codeValue: shortDescription,
			description: documentationText,
			carriedProperties: {
				valueOrigin: constructTypeFacts[constructType].optionOrigin,
				sourceInputName,
				sourceFileRelativePath,
				metaEdId,
			},
			origin: placeOf(construct),
		}),
	);
};

module.exports = { makeOptionValueNodes };

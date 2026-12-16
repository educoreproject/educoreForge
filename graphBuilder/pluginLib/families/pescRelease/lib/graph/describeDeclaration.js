'use strict';

// What elements and attributes have in common: what their type says of them, and which of the texts
// at hand explains them best.

const textUnlessBlank = (text) => (text.trim() === '' ? null : text);

const isCodeListBody = ({ derivations }) => derivations.some(({ enumerationValues }) => enumerationValues.length > 0);

// --------------------------------------------------
// THE TYPE
// Either a named one, whose definition is the target, or one written inside the declaration.

const describeTypeOf = ({ declaration, schemaFile, resolveReference }) => {
	const { typeAsWritten, anonymousType } = declaration;
	const { localName, typeQName, target } =
		typeAsWritten === null
			? { localName: null, typeQName: null, target: null }
			: resolveReference({ schemaFile, writtenName: typeAsWritten, symbolSpace: 'type' }).reference;
	const typeBody = anonymousType ? anonymousType.body : target && target.definition.content;
	const typeDocumentation = typeBody ? textUnlessBlank(typeBody.documentation) : null;
	const isCodeList = Boolean(typeBody) && isCodeListBody(typeBody);
	return {
		target,
		typeDocumentation,
		typeProperties: { typeQName, typeAsWritten, typeName: localName },
		// an element is often judged without its type in sight, so it carries its code list's name and text
		codeListProperties: isCodeList
			? { codeListName: target ? target.definition.name : null, codeListDocumentation: typeDocumentation }
			: {},
	};
};

// --------------------------------------------------
// THE BEST TEXT: ITS OWN, ELSE A LATER EDITION'S, ELSE ITS TYPE'S

const describeDocumentation = ({ declaration, borrow, typeDocumentation }) => {
	const documentation = textUnlessBlank(declaration.documentation);
	const borrowed = documentation ? null : borrow();
	const [effectiveDocumentation, documentationSource] = [
		[documentation, 'own'],
		[borrowed && borrowed.borrowedDocumentation, 'borrowed'],
		[typeDocumentation, 'type'],
	].find(([text]) => text) || [null, null];
	return {
		documentation,
		documentationValueList: declaration.documentationValues,
		effectiveDocumentation,
		documentationSource,
		...borrowed,
	};
};

module.exports = { describeTypeOf, describeDocumentation, textUnlessBlank, isCodeListBody };

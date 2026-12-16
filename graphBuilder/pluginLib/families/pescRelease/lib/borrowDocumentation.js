'use strict';

// An element without documentation may borrow that of a later edition of its library. It may when the
// later edition has a type of the same name and the same structure, with that element documented.
// The latest such edition is the donor.

const localName = (writtenName) => writtenName.replace(/^[^:]*:/, '');

// --------------------------------------------------
// EDITIONS
// urn:org:pesc:core:CoreMain:v1.17.0 is edition 1.17.0 of the library urn:org:pesc:core:CoreMain.

const describeEdition = ({ targetNamespace }) => {
	const [, libraryName, versionText] = /^(.*):v([^:]*)$/.exec(targetNamespace);
	return { libraryName, versionNumberList: versionText.split('.').map(Number) };
};

const compareVersions = (left, right) => {
	const differingIndex = left.findIndex((number, index) => number !== right[index]);
	return differingIndex === -1 ? 0 : left[differingIndex] - right[differingIndex];
};

// --------------------------------------------------
// STRUCTURE
// Its elements with their types and bounds, the names of its attributes, and what it derives from.
// Nothing else is compared. Prefixes are left out, because editions bind their own.

const describeElementType = ({ typeAsWritten, anonymousType }) => {
	if (typeAsWritten !== null) {
		return localName(typeAsWritten);
	}
	return anonymousType === null ? null : '(anonymous)';
};

const structureText = ({ content }) =>
	JSON.stringify([
		content.elements.map((element) => [
			element.name,
			describeElementType(element),
			element.minOccursAsWritten,
			element.maxOccursAsWritten,
		]),
		content.attributes.map(({ name }) => name),
		content.derivations.map(({ variety, baseAsWritten }) => [variety, localName(baseAsWritten)]),
	]);

// --------------------------------------------------
// THE DONOR

const makeDocumentationBorrower = ({ donorSchemaFileList }) => {
	const donorEditionList = donorSchemaFileList
		.map((schemaFile) => ({ schemaFile, ...describeEdition(schemaFile) }))
		.sort((left, right) => compareVersions(right.versionNumberList, left.versionNumberList));

	const borrowDocumentation = ({ schemaFile, definition, elementName }) => {
		if (definition.kind !== 'complexType') {
			return null;
		}
		const { libraryName, versionNumberList } = describeEdition(schemaFile);
		const donorList = donorEditionList
			.filter((edition) => edition.libraryName === libraryName)
			.filter((edition) => compareVersions(edition.versionNumberList, versionNumberList) > 0)
			.flatMap((edition) => {
				const isSameType = ({ kind, name }) => kind === 'complexType' && name === definition.name;
				const donorType = edition.schemaFile.definitions.find(isSameType);
				const donorElement = donorType && donorType.content.elements.find(({ name }) => name === elementName);
				const isDonor =
					donorElement && donorElement.documentation.trim() !== '' && structureText(donorType) === structureText(definition);
				return isDonor ? [{ donorFile: edition.schemaFile, documentation: donorElement.documentation }] : [];
			});
		if (donorList.length === 0) {
			return null;
		}
		const [{ donorFile, documentation }] = donorList;
		return {
			borrowedDocumentation: documentation,
			borrowedFrom: JSON.stringify({
				donorNamespace: donorFile.targetNamespace,
				donorFileName: donorFile.fileName,
				donorFileSha256: donorFile.sha256,
				donorOwningTypeName: definition.name,
			}),
		};
	};

	return { borrowDocumentation };
};

module.exports = { makeDocumentationBorrower };

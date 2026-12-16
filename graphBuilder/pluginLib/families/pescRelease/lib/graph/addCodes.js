'use strict';

// One node for each code of a code list, in the list's order.

const { definitionDigest } = require('../definitionDigest');
const { textUnlessBlank } = require('./describeDeclaration');

const listCodes = ({ derivations }) => derivations.flatMap(({ enumerationValues }) => enumerationValues);

const addCodes = ({ body, codeListId, schemaFile, isReached, writer }) => {
	const idList = listCodes(body).map((code, index) => {
		const { value, documentation, documentationValues } = code;
		const codePosition = index + 1;
		// encoded, because some codes end in a space and no ID may
		const idInRelease = `${codeListId}/code/${codePosition}:${encodeURIComponent(value)}`;
		writer.addNode({
			nodeKind: 'code',
			idInRelease,
			name: value,
			parentId: codeListId,
			properties: {
				sourceFileName: schemaFile.fileName,
				releaseIndependentId: idInRelease,
				definitionDigest: definitionDigest(code),
				reachableFromRoot: isReached,
				value,
				valueIsEmptyString: value === '' ? true : null,
				documentation: textUnlessBlank(documentation),
				documentationValueList: documentationValues,
				codePosition,
			},
		});
		writer.addEdge({ edgeType: 'HAS_VALUE', fromId: codeListId, toId: idInRelease });
		return idInRelease;
	});
	writer.addOrder({ ownerId: codeListId, listName: 'codes', idList, orderSemantics: 'document' });
};

module.exports = { addCodes, listCodes };

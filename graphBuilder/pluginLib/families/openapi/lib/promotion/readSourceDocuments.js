'use strict';

const collectStatements = require('./collectStatements');
const makeAddSchemaStatements = require('./addSchemaStatements');
const makeRestoreReferences = require('./restoreReferences');
const escapePointer = require('../escapePointer');

// What the publisher's documents say, as statements. They are never compared with the graph here.
const makeReadSourceDocuments = ({ addStatement, openapiProfile }) => {
	const { sourceLayout, schemaExclusionList } = openapiProfile;
	const addSchemaStatements = makeAddSchemaStatements({ openapiProfile });
	const isDereferenced = sourceLayout === 'dereferencedMultiFile';

	// What describes the service and not the data. Beside the schemas, each response, parameter and so on is named.
	const addOutOfScope = ({ statements, sourceFileName, document }) => {
		const { components, ...besideComponents } = document;
		const { schemas, ...besideSchemas } = components;
		[
			...Object.keys(besideComponents).map((memberName) => [memberName]),
			...Object.keys(besideSchemas).flatMap((memberName) =>
				Object.keys(besideSchemas[memberName]).map((entryName) => ['components', memberName, entryName])
			),
		].forEach((segmentList) => {
			const pointer = segmentList.map((segment) => `/${escapePointer(segment)}`).join('');
			statements.addKey(['outOfScope', sourceFileName, pointer], { omittedKind: 'outOfScopeByDeclaration' });
		});
	};

	// A component may be in several files. The forge refuses two that differ, so any of them will do.
	const uniteSchemas = ({ documentList }) => {
		const entryList = documentList.flatMap(({ document }) => Object.entries(document.components.schemas));
		return new Map(entryList.filter(([schemaName]) => !schemaExclusionList.includes(schemaName)));
	};

	const findFormFault = ({ documentList }) => {
		const wrong = documentList.find(({ document }) => !(document && document.components && document.components.schemas));
		return wrong ? `${wrong.sourceFileName} has no components.schemas` : '';
	};

	return ({ documentList }) => {
		const statements = collectStatements({ addStatement });
		const formFault = findFormFault({ documentList });
		if (formFault) {
			return { ...statements, faultList: [formFault] };
		}
		const schemaByName = uniteSchemas({ documentList });
		const restoreReferences = isDereferenced
			? makeRestoreReferences({ shapeByName: schemaByName })
			: (schema) => schema;

		documentList.forEach(({ sourceFileName, document }) => {
			addOutOfScope({ statements, sourceFileName, document });
			Object.keys(document.components.schemas)
				.filter((schemaName) => isDereferenced && schemaByName.has(schemaName))
				.forEach((schemaName) => statements.addFile({ sourceFileName, schemaName }));
		});
		schemaByName.forEach((schema, schemaName) =>
			addSchemaStatements({ statements, schemaName, schema: restoreReferences(schema) })
		);
		schemaExclusionList.forEach((schemaName) =>
			statements.addDeclared({ schemaName, pointer: '' }, { omittedKind: 'excludedSchema' })
		);
		return statements;
	};
};

module.exports = makeReadSourceDocuments;

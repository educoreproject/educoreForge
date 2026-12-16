'use strict';

// Finds the definition that a written name means.
//
// The same written name can mean two things in two files, because each file binds its own prefixes.
// So a name is always resolved from the file it stands in. XML Schema also keeps the names of types,
// elements and groups apart, and the symbol space says which of them is meant.
//
// readSource resolves every name of the release and stops when one fails. What comes after it can use
// the reference without looking at err.

const { builtInTypeNameList } = require('./xmlSchemaTypes.json');

const xmlSchemaNamespace = 'http://www.w3.org/2001/XMLSchema';

const symbolSpaceByKind = { complexType: 'type', simpleType: 'type', element: 'element', group: 'group' };

// A simple type that lists its values is a code list.
const nodeKindFor = ({ kind, content }) => {
	const isCodeList = kind === 'simpleType' && content.derivations.some(({ enumerationValues }) => enumerationValues.length > 0);
	return isCodeList ? 'codeList' : { complexType: 'type', simpleType: 'dataType', element: 'element', group: 'group' }[kind];
};

const qualifiedNameFor = ({ namespace, symbolSpace, localName }) => `${namespace}#${symbolSpace}/${localName}`;

// --------------------------------------------------
// EVERY DEFINITION OF THE RELEASE
// Its idInRelease is the same in every release that has it. A stableId is that with the standard before it.

const listDefinitions = ({ schemaFileList }) =>
	schemaFileList.flatMap((schemaFile) =>
		schemaFile.definitions.map((definition) => {
			const { targetNamespace } = schemaFile;
			const nodeKind = nodeKindFor(definition);
			return {
				qualifiedName: qualifiedNameFor({
					namespace: targetNamespace,
					symbolSpace: symbolSpaceByKind[definition.kind],
					localName: definition.name,
				}),
				nodeKind,
				idInRelease: `${nodeKind}/${targetNamespace}#${definition.name}`,
				schemaFile,
				definition,
			};
		}),
	);

const makeReferenceResolver = ({ schemaFileList }) => {
	const definitionByQualifiedName = new Map();
	const faultList = [];
	listDefinitions({ schemaFileList }).forEach((entry) => {
		if (definitionByQualifiedName.has(entry.qualifiedName)) {
			faultList.push(`${entry.schemaFile.fileName}: ${entry.qualifiedName} is defined twice`);
			return;
		}
		definitionByQualifiedName.set(entry.qualifiedName, entry);
	});

	// --------------------------------------------------
	// ONE NAME
	// The target is null for a type that XML Schema itself defines.

	const resolveReference = ({ schemaFile, writtenName, symbolSpace }) => {
		const [, prefix = '', localName] = /^(?:([^:]*):)?(.*)$/.exec(writtenName);
		const namespace = schemaFile.namespaceByPrefix[prefix];
		const refuse = (reason) => ({ err: `${schemaFile.fileName}: ${symbolSpace} '${writtenName}': ${reason}` });

		if (namespace === undefined) {
			return refuse(`the file doesn't bind the prefix '${prefix}'`);
		}
		const typeQName = `${namespace}#${localName}`;
		if (namespace === xmlSchemaNamespace && symbolSpace === 'type' && builtInTypeNameList.includes(localName)) {
			return { err: '', reference: { localName, typeQName, target: null } };
		}
		const target = definitionByQualifiedName.get(qualifiedNameFor({ namespace, symbolSpace, localName }));
		return target
			? { err: '', reference: { localName, typeQName, target } }
			: refuse(`nothing in the release defines it in ${namespace}`);
	};

	return { faultList, definitionList: [...definitionByQualifiedName.values()], resolveReference };
};

module.exports = { makeReferenceResolver };

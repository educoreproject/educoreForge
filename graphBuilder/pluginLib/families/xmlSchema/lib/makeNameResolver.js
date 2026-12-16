'use strict';

// Finds the definition a written name means.
//
//     makeNameResolver({ recordList, foreignNamespaceList }) -> { faultList, resolveName }
//     resolveName({ schemaFile, writtenName, symbolSpace }) -> { err, target }
//
// target is the definition's record, or null for a type of XML Schema's own and for a foreign name.
// Two files may bind one prefix to two namespaces, so a name is read with the prefixes of its own file.

const { splitName } = require('./readNames');
const { schemaNamespace, constructByName, builtInTypeList } = require('./schemaConstructs.json');

const addressOf = ({ namespace, symbolSpace, localName }) => `${symbolSpace} ${namespace}#${localName}`;

const makeNameResolver = ({ recordList, foreignNamespaceList }) => {
	const foreignNamespaces = new Set(foreignNamespaceList.map(({ namespace }) => namespace));
	const recordByAddress = new Map();
	const faultList = [];

	recordList.forEach((record) => {
		const { symbolSpace } = constructByName[record.node.construct];
		if (!symbolSpace) {
			return;
		}
		const address = addressOf({ namespace: record.schemaFile.targetNamespace, symbolSpace, localName: record.name });
		const first = recordByAddress.get(address);
		if (first) {
			faultList.push(`${address} is defined in ${first.schemaFile.filePath} and in ${record.schemaFile.filePath}`);
			return;
		}
		recordByAddress.set(address, record);
	});

	const resolveName = ({ schemaFile, writtenName, symbolSpace }) => {
		const { prefix, localName } = splitName(writtenName);
		const namespace = schemaFile.namespaceByPrefix[prefix];
		const isBuiltIn = namespace === schemaNamespace && symbolSpace === 'type' && builtInTypeList.includes(localName);
		if (isBuiltIn || foreignNamespaces.has(namespace)) {
			return { err: '', target: null };
		}
		const target = recordByAddress.get(addressOf({ namespace, symbolSpace, localName }));
		return target ? { err: '', target } : { err: `${schemaFile.filePath}: no ${symbolSpace} is named '${writtenName}'` };
	};

	return { faultList, resolveName };
};

module.exports = { makeNameResolver };

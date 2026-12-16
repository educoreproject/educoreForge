'use strict';

// Which files each schema set uses: its entry files and all they import or include, at any depth. An
// import of a foreign namespace, another publisher's, isn't followed.
//
//     followSchemaSets({ schemaByPath, xmlSchemaProfile })
//     -> { faultList, schemaFileList: [{ filePath, schemaSetNameList, ...schema }] }, by path

const path = require('path');

const { attributeOf } = require('./readNames');

const followSchemaSets = ({ schemaByPath, xmlSchemaProfile }) => {
	const { schemaSetList, filePathByLocation, foreignNamespaceList } = xmlSchemaProfile;
	const foreignNamespaces = new Set(foreignNamespaceList.map(({ namespace }) => namespace));
	const faultList = [];

	// The profile names the file of a web address. Any other location is relative to the importing file.
	const findImportedPath = ({ filePath, location }) =>
		filePathByLocation[location] || path.posix.join(path.posix.dirname(filePath), location);

	const listImportedPaths = ({ filePath }) => {
		const { rootNode, targetNamespace } = schemaByPath.get(filePath);
		return rootNode.children
			.filter(({ construct }) => construct === 'import' || construct === 'include')
			.map((node) => ({
				node,
				namespace: node.construct === 'include' ? targetNamespace : attributeOf(node, 'namespace'),
			}))
			.filter(({ namespace }) => !foreignNamespaces.has(namespace))
			.flatMap(({ node, namespace }) => {
				const location = attributeOf(node, 'schemaLocation') || '';
				const importedPath = findImportedPath({ filePath, location });
				const importedSchema = schemaByPath.get(importedPath);
				if (importedSchema && importedSchema.targetNamespace === namespace) {
					return [importedPath];
				}
				const wrong = importedSchema ? `leads to ${importedPath}, which has another namespace` : 'leads to no file';
				faultList.push(`${filePath} ${node.locator}: '${location}' for ${namespace} ${wrong}`);
				return [];
			});
	};

	const setNamesByPath = new Map();
	schemaSetList.forEach(({ schemaSetName, entryFileList }) => {
		const missingPathList = entryFileList.filter((filePath) => !schemaByPath.has(filePath));
		faultList.push(...missingPathList.map((filePath) => `the set ${schemaSetName} starts at ${filePath}, which isn't there`));

		// the loop takes in what is added while it runs
		const usedPaths = new Set(entryFileList.filter((filePath) => schemaByPath.has(filePath)));
		usedPaths.forEach((filePath) => {
			setNamesByPath.set(filePath, [...(setNamesByPath.get(filePath) || []), schemaSetName]);
			listImportedPaths({ filePath }).forEach((importedPath) => usedPaths.add(importedPath));
		});
	});

	const unusedPathList = [...schemaByPath.keys()].filter((filePath) => !setNamesByPath.has(filePath));
	faultList.push(...unusedPathList.map((filePath) => `no schema set uses ${filePath}, and the profile doesn't exclude it`));

	const schemaFileList = [...setNamesByPath.keys()].sort().map((filePath) => ({
		filePath,
		schemaSetNameList: setNamesByPath.get(filePath).sort(),
		...schemaByPath.get(filePath),
	}));
	return { faultList: [...new Set(faultList)], schemaFileList };
};

module.exports = { followSchemaSets };

'use strict';

// The release's schema files, written from the graph: { rebuiltFileList, writtenIds, faultList }
//
// Its prefixes are its own, since the graph keeps none. A file binds those that it uses.

const { makeDefinitionWriter, writeAnnotation } = require('./makeDefinitionWriter');
const { writeTag, writeComment } = require('./writeXml');

const makePrefixes = () => {
	const prefixByNamespace = new Map([['http://www.w3.org/2001/XMLSchema', 'xs']]);
	return {
		writeName: (qualifiedName) => {
			const [, namespace, name] = /^(.*)#([^#]*)$/.exec(qualifiedName);
			if (!prefixByNamespace.has(namespace)) {
				prefixByNamespace.set(namespace, `ns${prefixByNamespace.size}`);
			}
			return `${prefixByNamespace.get(namespace)}:${name}`;
		},
		listBindings: () =>
			Object.fromEntries([...prefixByNamespace].map(([namespace, prefix]) => [`xmlns:${prefix}`, namespace])),
	};
};

const readJson = (jsonText, whenAbsent) => (jsonText ? JSON.parse(jsonText) : whenAbsent);

const writeSchemaFiles = ({ rootStableId, definitionList, listChildren, listGroups }) => {
	const faultList = [];
	const writtenIds = new Set();

	const writeFile = ({ stableId, propertyByName }) => {
		writtenIds.add(stableId);
		const fileName = propertyByName.sourceFileName;
		const { writeName, listBindings } = makePrefixes();
		const { writeNode } = makeDefinitionWriter({ listChildren, listGroups, writeName, writtenIds, faultList });

		// imports and definitions have one numbering, and an annotation says which number it follows
		const childList = [
			...readJson(propertyByName.importList, []).map(({ namespace, schemaLocation, documentPosition }) => ({
				position: documentPosition,
				text: writeTag({ tag: 'xs:import', attributes: { namespace, schemaLocation } }),
			})),
			...definitionList
				.filter((node) => node.propertyByName.sourceFileName === fileName)
				.map((node) => ({ position: node.propertyByName.documentPosition, text: writeNode(node) })),
			...readJson(propertyByName.fileAnnotationList, []).map(({ afterDocumentPosition, documentationValueList }) => ({
				position: afterDocumentPosition + 0.5,
				text: writeAnnotation(documentationValueList),
			})),
		].sort((left, right) => left.position - right.position);

		const commentList = readJson(propertyByName.fileCommentList, []);
		const writeComments = (isHere) => commentList.filter(isHere).map(({ text }) => writeComment(text)).join('');
		const writeCommentsBefore = (childIndex) =>
			writeComments(({ beforeSchemaChildIndex }) => beforeSchemaChildIndex === childIndex);

		const childText = childList.map(({ text }, childIndex) => `${writeCommentsBefore(childIndex)}${text}\n`).join('');
		const schemaAttributes = Object.entries(readJson(propertyByName.schemaAttributeList, {})).map(([name, value]) => [
			name.replace(/^\{(.*)\}(.*)$/, (written, namespace, plainName) => writeName(`${namespace}#${plainName}`)),
			value,
		]);
		const text = [
			'<?xml version="1.0" encoding="UTF-8"?>\n',
			writeComments(({ placement }) => placement === 'prolog'),
			writeTag({
				tag: 'xs:schema',
				attributes: { ...Object.fromEntries(schemaAttributes), ...listBindings() },
				inner: `\n${childText}${writeCommentsBefore(childList.length)}`,
			}),
			writeComments(({ placement }) => placement === 'epilog'),
			'\n',
		].join('');
		return { fileName, text };
	};

	const rebuiltFileList = listChildren({ stableId: rootStableId, nodeKind: 'file' }).map(writeFile);
	return { rebuiltFileList, writtenIds, faultList };
};

module.exports = { writeSchemaFiles };

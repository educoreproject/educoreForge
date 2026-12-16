'use strict';

// The node of the release, with what its manifest entry says of it, and one node for each schema file.

const { rootId } = require('./makeGraphWriter');

const fileId = ({ targetNamespace }) => `file/${targetNamespace}`;

const jsonUnlessEmpty = (value) => (Object.keys(value).length === 0 ? null : JSON.stringify(value));

// --------------------------------------------------
// THE RELEASE

const addRelease = ({ parsed, writer }) => {
	const { releaseEntry, copiedFromManifest } = parsed.releaseManifest;
	const messageFile = parsed.schemaFileList.find(({ layer }) => layer === 'message');
	const idInRelease = 'release';
	writer.addNode({
		nodeKind: 'release',
		idInRelease,
		name: releaseEntry.releaseName,
		parentId: rootId,
		properties: {
			releaseName: releaseEntry.releaseName,
			standard: releaseEntry.standard,
			version: releaseEntry.version,
			closureDigest: releaseEntry.closureDigest,
			closureDate: releaseEntry.closureDate,
			closureDatePrecision: releaseEntry.closureDateEvidence.datePrecision,
			closureDateEvidence: JSON.stringify(releaseEntry.closureDateEvidence),
			verdict: releaseEntry.verdict,
			pinDecisionsApplied: JSON.stringify(releaseEntry.pinDecisionsApplied),
			librariesNamed: releaseEntry.librariesNamed,
			// PESC writes a release's change log in the comments of its message file
			rootChangeLogLineList: messageFile.commentList.map(({ text }) => text),
			expanderManifestFormat: copiedFromManifest.manifestFormat,
			sourceCorpusDigest: copiedFromManifest.sourceCorpus.corpusDigest,
		},
	});
	writer.addEdge({ edgeType: 'HAS_SUPPORT', fromId: rootId, toId: idInRelease });
};

// --------------------------------------------------
// THE FILES

// The graph keeps no prefixes, so an attribute with one is named by its namespace: {namespace}name.
const nameByNamespace = ({ schemaAttributes, namespaceByPrefix }) =>
	Object.fromEntries(
		Object.entries(schemaAttributes).map(([attributeName, value]) => [
			attributeName.replace(/^([^:]+):/, (written, prefix) => `{${namespaceByPrefix[prefix]}}`),
			value,
		]),
	);

const addFile = ({ schemaFile, writer }) => {
	const { fileName, sha256, byteCount, targetNamespace, layer, imports, annotationList, commentList, definitions } = schemaFile;
	const idInRelease = fileId(schemaFile);
	const importList = imports.map(({ namespaceAsWritten, schemaLocationAsWritten, documentPosition }) => ({
		namespace: namespaceAsWritten,
		schemaLocation: schemaLocationAsWritten,
		documentPosition,
	}));
	const fileAnnotationList = annotationList.map(({ afterDocumentPosition, documentationValues }) => ({
		afterDocumentPosition,
		documentationValueList: documentationValues,
	}));
	const firstText = annotationList.flatMap(({ documentationValues }) => documentationValues)[0] || '';
	writer.addNode({
		nodeKind: 'file',
		idInRelease,
		name: fileName,
		parentId: rootId,
		properties: {
			sourceFileName: fileName,
			releaseIndependentId: idInRelease,
			sha256,
			byteCount,
			targetNamespace,
			layer,
			importList: JSON.stringify(importList),
			schemaAttributeList: jsonUnlessEmpty(nameByNamespace(schemaFile)),
			fileDocumentation: firstText.trim() === '' ? null : firstText,
			fileAnnotationList: jsonUnlessEmpty(fileAnnotationList),
			fileCommentList: jsonUnlessEmpty(commentList),
		},
	});
	writer.addEdge({ edgeType: 'HAS_SUPPORT', fromId: rootId, toId: idInRelease });
};

const addReleaseAndFiles = ({ parsed, writer }) => {
	addRelease({ parsed, writer });
	parsed.schemaFileList.forEach((schemaFile) => addFile({ schemaFile, writer }));
};

module.exports = { addReleaseAndFiles, fileId };

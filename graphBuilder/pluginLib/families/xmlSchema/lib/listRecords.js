'use strict';

// Walks the files and says which constructs become nodes. Everything else (sequences, restrictions,
// facets, annotations, comments) stays, word for word and in order, in the structureList of the nearest
// node above it.
//
//     listRecords({ schemaFileList, standardKey, rootStableId }) -> { faultList, recordList, referenceList }
//
// A record is a node to be: { node, schemaFile, nodeKind, role, stableId, name, path, parentRecord,
// parentEdgeType, owningName, structureList }. A reference is a written name and the record it leaves.

const { splitName, attributeOf } = require('./readNames');
const { constructByName, referenceList: referenceRuleList } = require('./schemaConstructs.json');

const declarationConstructList = ['globalElement', 'localElement', 'localAttribute'];
const fieldOwnerConstructList = ['globalComplexType', 'anonymousComplexType', 'globalGroup', 'globalAttributeGroup'];

// --------------------------------------------------
// IDs
// A definition is named by its namespace, not its file.

const namespacePath = (namespace) => namespace.replace(/^https?:\/\//, '').replace(/\/+$/, '');

// A code's letters that aren't safe in an ID are written as %XX.
const encodeCode = (code) =>
	[...code]
		.map((character) =>
			/[A-Za-z0-9@_$.:-]/.test(character)
				? character
				: encodeURIComponent(character).replace(/[!'()*]/g, (mark) => `%${mark.charCodeAt(0).toString(16).toUpperCase()}`),
		)
		.join('');

// --------------------------------------------------
// WHAT GOES INTO A STRUCTURE LIST

const structureEntry = ({ locator, construct, localTag, attributeList, documentationText }) => ({
	locator,
	construct,
	localTag,
	attributeList,
	...(documentationText !== undefined && { documentationText }),
});

const commentEntries = ({ locator, commentList }) =>
	commentList.map(({ beforeChildIndex, text }, commentIndex) => ({
		locator,
		construct: 'comment',
		commentIndex,
		beforeChildIndex,
		commentText: text,
	}));

const outerCommentEntries = ({ commentList, placement }) =>
	commentList.map((commentText, commentIndex) => ({ locator: '/', construct: 'comment', placement, commentIndex, commentText }));

const hasCodes = (simpleTypeNode) =>
	simpleTypeNode.children.some(
		({ localTag, children }) => localTag === 'restriction' && children.some(({ construct }) => construct === 'enumeration'),
	);

const listRecords = ({ schemaFileList, standardKey, rootStableId }) => {
	const recordList = [];
	const referenceList = [];
	const faultList = [];

	// --------------------------------------------------
	// THE RECORD OF A CONSTRUCT, BY WHAT IT BECOMES

	const definitionRecord = ({ node, schemaFile }) => {
		const name = attributeOf(node, 'name');
		const { symbolSpace } = constructByName[node.construct];
		return { name, path: name, stableId: `${standardKey}:${symbolSpace}/${namespacePath(schemaFile.targetNamespace)}#${name}` };
	};

	// A type without a name takes that of the element or attribute it is written in.
	const anonymousRecord = ({ parentRecord }) => ({
		name: parentRecord.name,
		path: parentRecord.path,
		stableId: `${parentRecord.stableId}/anon`,
		owningName: parentRecord.name,
	});

	const isWrittenInDeclaration = ({ parentRecord }) => declarationConstructList.includes(parentRecord.node.construct);

	const recordMakerByKind = {
		class: (request) =>
			request.node.construct === 'globalComplexType'
				? { ...definitionRecord(request), nodeKind: 'class', role: 'DmeClass', parentEdgeType: 'HAS_CLASS', isBelowRoot: true }
				: {
						...anonymousRecord(request),
						nodeKind: 'class',
						role: 'DmeClass',
						parentEdgeType: 'REFERENCES_TYPE',
						isMisplaced: !isWrittenInDeclaration(request),
					},
		simpleType: (request) => {
			const kind = hasCodes(request.node)
				? { nodeKind: 'optionSet', role: 'DmeOptionSet', parentEdgeType: 'HAS_OPTION_SET', codeSet: new Set() }
				: { nodeKind: 'support', role: 'DmeSupport', parentEdgeType: 'REFERENCES_TYPE' };
			return request.node.construct === 'globalSimpleType'
				? { ...kind, ...definitionRecord(request), parentEdgeType: 'HAS_DEFINITION' }
				: { ...kind, ...anonymousRecord(request), isMisplaced: !isWrittenInDeclaration(request) };
		},
		support: (request) => ({
			...definitionRecord(request),
			nodeKind: 'support',
			role: 'DmeSupport',
			parentEdgeType: 'HAS_DEFINITION',
		}),
		property: ({ node, parentRecord }) => {
			const name = attributeOf(node, 'name') || splitName(attributeOf(node, 'ref')).localName;
			return {
				name,
				path: `${parentRecord.path}.${name}`,
				stableId: `${parentRecord.stableId}/${constructByName[node.construct].idSegment}/${name}`,
				owningName: parentRecord.name,
				nodeKind: 'property',
				role: 'DmeProperty',
				parentEdgeType: 'HAS_PROPERTY',
				isMisplaced: !fieldOwnerConstructList.includes(parentRecord.node.construct),
			};
		},
		optionValue: ({ node, parentRecord }) => {
			const name = attributeOf(node, 'value');
			return {
				name,
				path: `${parentRecord.path}.${name}`,
				stableId: `${parentRecord.stableId}/code/${encodeCode(name)}`,
				owningName: parentRecord.name,
				nodeKind: 'optionValue',
				role: 'DmeOptionValue',
				parentEdgeType: 'HAS_VALUE',
				isMisplaced: !parentRecord.codeSet,
			};
		},
	};

	// --------------------------------------------------
	// THE WALK

	const noteReferences = ({ node, schemaFile, record }) => {
		referenceRuleList
			.filter(({ construct }) => construct === node.construct)
			.forEach((rule) => {
				const writtenText = attributeOf(node, rule.attributeName) || '';
				// only a union names several types
				const writtenNameList = writtenText.split(/\s+/).filter((writtenName) => writtenName);
				referenceList.push(...writtenNameList.map((writtenName) => ({ node, schemaFile, record, rule, writtenName })));
			});
	};

	// A code listed twice is one value. The second stays in the structure list, like a construct without a node.
	const isRepeatedCode = ({ node, parentRecord }) =>
		node.construct === 'enumeration' && Boolean(parentRecord.codeSet?.has(attributeOf(node, 'value')));

	const visitNode = ({ node, schemaFile, parentRecord }) => {
		const { becomes } = constructByName[node.construct];
		if (becomes === 'structure' || isRepeatedCode({ node, parentRecord })) {
			parentRecord.structureList.push(structureEntry(node), ...commentEntries(node));
			noteReferences({ node, schemaFile, record: parentRecord });
			node.children.forEach((childNode) => visitNode({ node: childNode, schemaFile, parentRecord }));
			return;
		}

		const { isMisplaced, isBelowRoot, ...made } = recordMakerByKind[becomes]({ node, schemaFile, parentRecord });
		if (isMisplaced) {
			faultList.push(`${schemaFile.filePath} ${node.locator}: ${node.construct} can't stand in ${parentRecord.node.construct}`);
		}
		if (becomes === 'optionValue') {
			parentRecord.codeSet?.add(made.name);
		}
		const record = {
			...made,
			node,
			schemaFile,
			parentRecord,
			parentStableId: isBelowRoot ? rootStableId : parentRecord.stableId,
			structureList: commentEntries(node),
		};
		recordList.push(record);
		noteReferences({ node, schemaFile, record });
		node.children.forEach((childNode) => visitNode({ node: childNode, schemaFile, parentRecord: record }));
	};

	schemaFileList.forEach((schemaFile) => {
		const { filePath, rootNode, prologCommentList, epilogCommentList } = schemaFile;
		const fileRecord = {
			node: rootNode,
			schemaFile,
			nodeKind: 'schemaFile',
			role: 'DmeSupport',
			stableId: `${standardKey}:schemaFile/${filePath}`,
			name: filePath,
			path: filePath,
			parentStableId: rootStableId,
			parentEdgeType: 'HAS_SUPPORT',
			structureList: [
				...outerCommentEntries({ commentList: prologCommentList, placement: 'prolog' }),
				...commentEntries(rootNode),
			],
		};
		recordList.push(fileRecord);
		rootNode.children.forEach((node) => visitNode({ node, schemaFile, parentRecord: fileRecord }));
		fileRecord.structureList.push(...outerCommentEntries({ commentList: epilogCommentList, placement: 'epilog' }));
	});

	return { faultList, recordList, referenceList };
};

module.exports = { listRecords };

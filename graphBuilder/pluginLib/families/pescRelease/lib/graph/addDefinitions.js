'use strict';

// Every definition of every file, with all that is written inside it: elements, attributes, codes, and
// types without a name, which have elements of their own. It gives the list of what it can't make.

const { definitionDigest } = require('../definitionDigest');
const { elementId, anonymousTypeId } = require('../findOccurrences');
const { describeTypeOf, describeDocumentation, isCodeListBody } = require('./describeDeclaration');
const { textUnlessBlank } = require('./unlessEmpty');
const { describeBody, listGroupNames } = require('./describeBody');
const { addCodes } = require('./addCodes');
const { describePaths } = require('./describePaths');
const readablePath = require('../../../../names/readablePath');
const { rootId } = require('./makeGraphWriter');
const { fileId } = require('./addReleaseAndFiles');
const { ownerOfDefinitionByNodeKind, orderSemanticsByCompositor } = require('./nodeKinds.json');

const addDefinitions = ({ release, writer, borrowDocumentation }) => {
	const { definitionList, resolveReference, reachedDefinitionIds, occurrenceListByDeclaration, rootElementId } = release;

	const faultList = [];

	const isDeclarationReached = (declarationId) =>
		declarationId === rootElementId || occurrenceListByDeclaration.has(declarationId);

	const describePathsOf = (declarationId) =>
		occurrenceListByDeclaration.has(declarationId)
			? describePaths({ occurrenceList: occurrenceListByDeclaration.get(declarationId) })
			: {};

	const addTypeEdge = ({ declarationId, target }) => {
		if (target) {
			const edgeType = target.nodeKind === 'codeList' ? 'HAS_OPTION_SET' : 'REFERENCES_TYPE';
			writer.addEdge({ edgeType, fromId: declarationId, toId: target.idInRelease });
		}
	};

	// --------------------------------------------------
	// A TYPE OR GROUP

	// The node of a type or group, named or not, and everything below it.
	const addBody = ({ nodeKind, idInRelease, name, parentId, owningName, body, schemaFile, definition, isReached, properties }) => {
		const { base, derivationVariety, bodyProperties } = describeBody({ nodeKind, body, schemaFile, resolveReference });
		writer.addNode({
			nodeKind,
			idInRelease,
			name,
			parentId,
			owningName,
			properties: {
				sourceFileName: schemaFile.fileName,
				releaseIndependentId: idInRelease,
				reachableFromRoot: isReached,
				targetNamespace: schemaFile.targetNamespace,
				...bodyProperties,
				...properties,
			},
		});
		if (base) {
			writer.addEdge({ edgeType: 'SUBCLASS_OF', fromId: idInRelease, toId: base.idInRelease, edgeProperties: { derivationVariety } });
		}
		addCodes({ body, codeListId: idInRelease, schemaFile, isReached, writer });
		addElements({ body, ownerId: idInRelease, schemaFile, definition });
		addAttributes({ body, ownerId: idInRelease, schemaFile, definition, isReached });
		addGroupEdges({ body, ownerId: idInRelease, schemaFile });
	};

	// --------------------------------------------------
	// WHAT STANDS INSIDE IT
	// definition is the one with a name that all this stands in; inside a type without a name it is null.

	const addElements = ({ body, ownerId, schemaFile, definition }) => {
		const idList = body.elements.map((element) => {
			const idInRelease = elementId({ ownerId, element });
			const { target, typeDocumentation, typeProperties, codeListProperties } = describeTypeOf({
				declaration: element,
				schemaFile,
				resolveReference,
			});
			const borrow = () => definition && borrowDocumentation({ schemaFile, definition, elementName: element.name });
			writer.addNode({
				nodeKind: 'localElement',
				idInRelease,
				name: element.name,
				parentId: ownerId,
				properties: {
					sourceFileName: schemaFile.fileName,
					sequencePosition: element.sequencePosition,
					releaseIndependentId: idInRelease,
					definitionDigest: definitionDigest({ element, resolvedType: target && target.definition }),
					reachableFromRoot: isDeclarationReached(idInRelease),
					...typeProperties,
					minOccursAsWritten: element.minOccursAsWritten,
					maxOccursAsWritten: element.maxOccursAsWritten,
					nillableAsWritten: element.nillableAsWritten,
					formAsWritten: element.formAsWritten,
					defaultAsWritten: element.defaultAsWritten,
					fixedAsWritten: element.fixedAsWritten,
					owningTypeName: definition && definition.name,
					...describeDocumentation({ declaration: element, borrow, typeDocumentation }),
					...codeListProperties,
					precedingCommentList: element.precedingCommentValues,
					...describePathsOf(idInRelease),
				},
			});
			writer.addEdge({ edgeType: 'HAS_PROPERTY', fromId: ownerId, toId: idInRelease });
			addTypeEdge({ declarationId: idInRelease, target });
			addAnonymousType({ declaration: element, declarationId: idInRelease, schemaFile, isReached: isDeclarationReached(idInRelease) });
			return idInRelease;
		});
		const orderSemantics = body.contentModelShape && orderSemanticsByCompositor[body.contentModelShape.compositor];
		writer.addOrder({ ownerId, listName: 'elements', idList, orderSemantics });
	};

	const addAttributes = ({ body, ownerId, schemaFile, definition, isReached }) => {
		body.attributes.forEach((attribute) => {
			const { name, attributePosition, useAsWritten } = attribute;
			const idInRelease = `${ownerId}/attr/${attributePosition}:${name}`;
			if (isReached) {
				// an occurrence is found by a path of elements, and an attribute has none
				faultList.push(`the document reaches the attribute ${idInRelease}, and it would get no occurrence`);
			}
			const { target, typeDocumentation, typeProperties } = describeTypeOf({ declaration: attribute, schemaFile, resolveReference });
			writer.addNode({
				nodeKind: 'attribute',
				idInRelease,
				name,
				parentId: ownerId,
				properties: {
					sourceFileName: schemaFile.fileName,
					sequencePosition: attributePosition,
					releaseIndependentId: idInRelease,
					definitionDigest: definitionDigest({ attribute, resolvedType: target && target.definition }),
					reachableFromRoot: isReached,
					...typeProperties,
					useAsWritten,
					owningTypeName: definition && definition.name,
					...describeDocumentation({ declaration: attribute, borrow: () => null, typeDocumentation }),
				},
			});
			writer.addEdge({ edgeType: 'HAS_PROPERTY', fromId: ownerId, toId: idInRelease });
			addTypeEdge({ declarationId: idInRelease, target });
			addAnonymousType({ declaration: attribute, declarationId: idInRelease, schemaFile, isReached });
		});
	};

	const addGroupEdges = ({ body, ownerId, schemaFile }) => {
		const groupNameList = body.contentModelShape ? listGroupNames(body.contentModelShape) : [];
		groupNameList.forEach((writtenName) => {
			const { target } = resolveReference({ schemaFile, writtenName, symbolSpace: 'group' }).reference;
			writer.addEdge({ edgeType: 'REFERENCES', fromId: ownerId, toId: target.idInRelease });
		});
	};

	const addAnonymousType = ({ declaration, declarationId, schemaFile, isReached }) => {
		const { anonymousType, name } = declaration;
		if (!anonymousType) {
			return;
		}
		const { typeVariety, body } = anonymousType;
		const simpleNodeKind = isCodeListBody(body) ? 'codeList' : 'dataType';
		const nodeKind = typeVariety === 'complexType' ? 'anonymousType' : simpleNodeKind;
		const idInRelease = anonymousTypeId({ declarationId });
		const properties = { definitionDigest: definitionDigest(anonymousType) };
		addBody({ nodeKind, idInRelease, parentId: declarationId, owningName: name, body, schemaFile, definition: null, isReached, properties });
		addTypeEdge({ declarationId, target: { nodeKind, idInRelease } });
	};

	// --------------------------------------------------
	// THE DEFINITIONS THEMSELVES

	const addGlobalElement = ({ idInRelease, schemaFile, definition }) => {
		const { target, typeProperties } = describeTypeOf({ declaration: definition, schemaFile, resolveReference });
		const { name, documentPosition, documentation, documentationValues, substitutionGroupAsWritten } = definition;
		const { typeQName: substitutionGroupQName, target: head } =
			substitutionGroupAsWritten === null
				? { typeQName: null, target: null }
				: resolveReference({ schemaFile, writtenName: substitutionGroupAsWritten, symbolSpace: 'element' }).reference;
		const isReached = isDeclarationReached(idInRelease);
		writer.addNode({
			nodeKind: 'element',
			idInRelease,
			name,
			parentId: rootId,
			properties: {
				sourceFileName: schemaFile.fileName,
				documentPosition,
				releaseIndependentId: idInRelease,
				definitionDigest: definitionDigest({ globalElement: definition, resolvedType: target && target.definition }),
				reachableFromRoot: isReached,
				targetNamespace: schemaFile.targetNamespace,
				documentation: textUnlessBlank(documentation),
				documentationValueList: documentationValues,
				...typeProperties,
				substitutionGroupQName,
				abstractAsWritten: definition.abstractAsWritten,
				nillableAsWritten: definition.nillableAsWritten,
				contextText: idInRelease === rootElementId ? readablePath({ nameList: [name] }) : null,
			},
		});
		addTypeEdge({ declarationId: idInRelease, target });
		if (head) {
			writer.addEdge({ edgeType: 'REFERENCES', fromId: idInRelease, toId: head.idInRelease });
		}
		addAnonymousType({ declaration: definition, declarationId: idInRelease, schemaFile, isReached });
	};

	definitionList.forEach(({ nodeKind, idInRelease, schemaFile, definition }) => {
		const { owner, edgeType } = ownerOfDefinitionByNodeKind[nodeKind];
		writer.addEdge({ edgeType, fromId: owner === 'root' ? rootId : fileId(schemaFile), toId: idInRelease });
		if (nodeKind === 'element') {
			addGlobalElement({ idInRelease, schemaFile, definition });
			return;
		}
		const { name, documentPosition, abstractAsWritten, content: body } = definition;
		const isReached = reachedDefinitionIds.has(idInRelease);
		const properties = { documentPosition, definitionDigest: definitionDigest(definition), abstractAsWritten };
		addBody({ nodeKind, idInRelease, name, parentId: rootId, body, schemaFile, definition, isReached, properties });
	});

	Map.groupBy(definitionList, ({ schemaFile }) => schemaFile).forEach((fileDefinitionList, schemaFile) => {
		const idList = fileDefinitionList.map(({ idInRelease }) => idInRelease);
		writer.addOrder({ ownerId: fileId(schemaFile), listName: 'definitions', idList, orderSemantics: 'document' });
	});

	return { faultList };
};

module.exports = { addDefinitions };

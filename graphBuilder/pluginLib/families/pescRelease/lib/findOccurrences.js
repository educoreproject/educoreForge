'use strict';

// Every place where an element can stand in a document of the release, found by walking down from the
// message's root element. An occurrence is one element at one path.
//
// The walk goes through
//     content   the elements of an element's type, in their order, those of its groups too
//     base      the elements of the types that type extends, which come before its own
//     xsiType   the elements of types that extend it, because a document may name one with xsi:type.
//               Only types that no reached element has by the first two ways
// It doesn't go through xs:any, where anything may stand. A type that is already open on the path
// isn't entered again: its element is an occurrence, with nothing below it.
// Nor does it follow substitution groups: it would reach one only through an element that refers to
// its head, and the reader knows no such element.
//
// reachedDefinitionIds has the types of elements, the extensions walked and the groups. A type that is
// only the base of another isn't in it, though its elements are walked.
//
// IDs are those of the release, without the standard in front.

const elementId = ({ ownerId, element }) => `${ownerId}/el/${element.sequencePosition}:${element.name}`;
const anonymousTypeId = ({ declarationId }) => `${declarationId}/anon`;

const isRootElement = ({ nodeKind, schemaFile }) => nodeKind === 'element' && schemaFile.layer === 'message';

// --------------------------------------------------
// WHICH TYPE EXTENDS WHICH

const makeExtensionFinder = ({ definitionList, resolveReference }) => {
	const findBase = ({ schemaFile, definition }) => {
		const extension = definition.content.derivations.find(({ variety }) => variety === 'extension');
		if (!extension) {
			return null;
		}
		const { target } = resolveReference({ schemaFile, writtenName: extension.baseAsWritten, symbolSpace: 'type' }).reference;
		return target && target.nodeKind === 'type' ? target : null;
	};

	const typeList = definitionList.filter(({ nodeKind }) => nodeKind === 'type');
	const extensionListByBase = Map.groupBy(typeList, findBase);

	return { findBase, listExtensions: (entry) => extensionListByBase.get(entry) || [] };
};

// --------------------------------------------------
// ONE WALK
// A step says where the walk is: the occurrence above, the types open on the path, whether the
// elements come from a base, and which type a document must name with xsi:type to get here.

const walkFromRoots = ({ definitionList, resolveReference, extensionFinder, mayBeNamed }) => {
	const occurrenceList = [];
	const reachedDefinitionIds = new Set();
	const elementTypeIds = new Set();

	const findTarget = ({ schemaFile, writtenName, symbolSpace }) => {
		const { target } = resolveReference({ schemaFile, writtenName, symbolSpace }).reference;
		if (target) {
			reachedDefinitionIds.add(target.idInRelease);
		}
		return target;
	};

	const visitElement = ({ element, schemaFile, ownerId, step }) => {
		const declarationId = elementId({ ownerId, element });
		const nameList = [...step.parent.nameList, element.name];
		const occurrence = {
			idInRelease: `${declarationId}/at/${nameList.join('/')}`,
			declarationId,
			nameList,
			parentId: step.parent.idInRelease,
			reachableVia: step.xsiTypeName ? 'xsiType' : step.isInBase ? 'base' : 'content',
			xsiTypeName: step.xsiTypeName,
		};
		occurrenceList.push(occurrence);
		visitTypeOf({ declaration: element, declarationId, schemaFile, step: { ...step, parent: occurrence, isInBase: false } });
	};

	const visitParticles = ({ particles, body, schemaFile, ownerId, step }) => {
		particles.forEach((particle) => {
			if (particle.element !== undefined) {
				visitElement({ element: body.elements[particle.element - 1], schemaFile, ownerId, step });
			} else if (particle.compositor !== undefined) {
				visitParticles({ particles: particle.particles, body, schemaFile, ownerId, step });
			} else if (particle.groupRef !== undefined) {
				visitDefinition({ entry: findTarget({ schemaFile, writtenName: particle.groupRef, symbolSpace: 'group' }), step });
			}
		});
	};

	const visitBody = ({ body, schemaFile, ownerId, step }) => {
		if (body.contentModelShape !== null) {
			visitParticles({ particles: body.contentModelShape.particles, body, schemaFile, ownerId, step });
		}
	};

	const visitDefinition = ({ entry, step }) => {
		visitBody({ body: entry.definition.content, schemaFile: entry.schemaFile, ownerId: entry.idInRelease, step });
	};

	const visitWithBases = ({ entry, step }) => {
		const base = extensionFinder.findBase(entry);
		if (base) {
			visitWithBases({ entry: base, step: { ...step, isInBase: true } });
		}
		visitDefinition({ entry, step });
	};

	const visitExtensions = ({ entry, step }) => {
		extensionFinder
			.listExtensions(entry)
			.filter(mayBeNamed)
			.filter(({ idInRelease }) => !step.openTypeIds.includes(idInRelease))
			.forEach((extension) => {
				reachedDefinitionIds.add(extension.idInRelease);
				const openTypeIds = [...step.openTypeIds, extension.idInRelease];
				const extensionStep = { ...step, openTypeIds, xsiTypeName: extension.definition.name };
				visitDefinition({ entry: extension, step: extensionStep });
				visitExtensions({ entry: extension, step: extensionStep });
			});
	};

	const visitTypeOf = ({ declaration, declarationId, schemaFile, step }) => {
		const { typeAsWritten, anonymousType } = declaration;
		if (anonymousType !== null) {
			visitBody({ body: anonymousType.body, schemaFile, ownerId: anonymousTypeId({ declarationId }), step });
			return;
		}
		const entry = typeAsWritten === null ? null : findTarget({ schemaFile, writtenName: typeAsWritten, symbolSpace: 'type' });
		if (!entry || entry.nodeKind !== 'type') {
			return;
		}
		elementTypeIds.add(entry.idInRelease);
		if (step.openTypeIds.includes(entry.idInRelease)) {
			return;
		}
		const typeStep = { ...step, openTypeIds: [...step.openTypeIds, entry.idInRelease] };
		visitWithBases({ entry, step: typeStep });
		visitExtensions({ entry, step: typeStep });
	};

	definitionList.filter(isRootElement).forEach(({ idInRelease, definition, schemaFile }) => {
		const parent = { idInRelease, nameList: [definition.name] };
		const step = { parent, openTypeIds: [], isInBase: false, xsiTypeName: null };
		visitTypeOf({ declaration: definition, declarationId: idInRelease, schemaFile, step });
	});

	return { occurrenceList, reachedDefinitionIds, elementTypeIds };
};

// --------------------------------------------------
// THE RELEASE
// The first walk finds the types that elements have without xsi:type; the second leaves those out of
// what a document may name.

const findOccurrences = ({ definitionList, resolveReference }) => {
	const extensionFinder = makeExtensionFinder({ definitionList, resolveReference });
	const walk = (mayBeNamed) => walkFromRoots({ definitionList, resolveReference, extensionFinder, mayBeNamed });
	const { elementTypeIds } = walk(() => false);
	const { occurrenceList, reachedDefinitionIds } = walk(({ idInRelease }) => !elementTypeIds.has(idInRelease));
	return { occurrenceList, reachedDefinitionIds };
};

module.exports = { findOccurrences, isRootElement, elementId, anonymousTypeId };

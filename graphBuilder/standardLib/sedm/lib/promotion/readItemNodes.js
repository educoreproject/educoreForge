'use strict';

// The items of the structures file again. A node's label says which section it is from, and a
// reference to its whole says that it is a part.

const { itemParts, asText } = require('./statementParts');

const readItemNodes = ({ graph, structuresProfile, say }) => {
	const { read, referenceList, ownedNodesOf, sayUnread } = graph;
	const { sectionList } = structuresProfile;

	const sectionOf = ({ labels = [] }) => sectionList.find(({ perStandardLabel }) => labels.includes(perStandardLabel));

	const partReferenceByNode = new Map(
		referenceList
			.filter(({ from, locator }) => sectionOf(from)?.partSection?.locator === locator)
			.map((reference) => [reference.from, reference]),
	);

	// One of the property names is always a list in a graph. The text of the list is then its only entry.
	const unwrap = (value) => (Array.isArray(value) && value.length === 1 ? value[0] : value);

	const listFields = ({ nameFieldName, descriptionFieldName, propertyNameByFieldName }) =>
		[
			[nameFieldName, 'name'],
			[descriptionFieldName, 'description'],
			...Object.entries(propertyNameByFieldName),
		].filter(([fieldName]) => fieldName);

	const describe = (node) => {
		const wholeSection = sectionOf(node);
		const partReference = partReferenceByNode.get(node);
		const section = partReference ? wholeSection.partSection : wholeSection;
		const propertyNameByFieldName = Object.fromEntries(listFields(section));
		const identity = read(node, propertyNameByFieldName[section.identityFieldName]);
		const parentIdentityList = partReference ? describe(partReference.to).identityList : [];
		return { section, supportKind: wholeSection.supportKind, identityList: [...parentIdentityList, identity] };
	};

	// --------------------------------------------------
	// ITEMS

	ownedNodesOf('DmeSupport').forEach((node) => {
		if (!sectionOf(node)) {
			sayUnread(node.stableId);
			return;
		}
		const { section, supportKind, identityList } = describe(node);
		const prefix = itemParts({ supportKind, identityList });
		say([...prefix, 'declared']);
		listFields(section)
			.map(([fieldName, propertyName]) => [fieldName, read(node, propertyName)])
			.filter(([, value]) => value !== undefined)
			.forEach(([fieldName, value]) => say([...prefix, fieldName, asText(unwrap(value))]));
	});

	// --------------------------------------------------
	// REFERENCES

	const readItemReference = (reference) => {
		const { from, to, locator, edgeText } = reference;
		const [source, target] = [from, to].map((node) => sectionOf(node) && describe(node));
		const targetIdentity = target?.identityList.join('/');
		const isDeclared = source?.section.referenceList?.some(
			(row) => row.locator === locator && row.targetKind === target?.supportKind,
		);
		if (partReferenceByNode.get(from) === reference) {
			say([...itemParts(source), 'partOf', locator, targetIdentity]);
		} else if (isDeclared) {
			say([...itemParts(source), 'reference', locator, target.supportKind, targetIdentity]);
		} else {
			sayUnread(edgeText, locator);
		}
	};

	return { readItemReference };
};

module.exports = { readItemNodes };

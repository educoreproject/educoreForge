'use strict';

// Writes the parts of a use case document again that more than one place in it can hold. Each
// rebuilder takes { edge, target } and gives what the document says in that place.

// The program made these IDs, for things that the documents give none.
const madeIdStart = 'usecase:';

const sayIdentifier = (stableId) => (stableId.startsWith(madeIdStart) ? undefined : stableId);

const makeRebuilders = ({ graph }) => {
	// A document leaves out a list that would be empty.
	const rebuildList = ({ fromStableId, edgeTypeList, rebuild }) => {
		const foundList = graph.follow({ fromStableId, edgeTypeList });
		return foundList.length > 0 ? foundList.map(rebuild) : undefined;
	};

	// What is said in full in one document is only referred to in another.
	const makeShared =
		(sayInFull) =>
		({ edge, target }) =>
			edge.read('statedInline')
				? { identifier: sayIdentifier(target.stableId), ...sayInFull(target) }
				: { ref: target.stableId };

	const rebuildEvent = makeShared((event) => ({ name: event.read('name') }));
	const rebuildCondition = makeShared((condition) => ({ statement: condition.read('name') }));
	const rebuildValueDriver = makeShared((driver) => ({ title: driver.read('name'), motivation: driver.read('motivation') }));

	const rebuildResource = ({ target }) => ({
		identifier: sayIdentifier(target.stableId),
		title: target.read('name'),
		url: target.read('url'),
	});

	// --------------------------------------------------
	// CITATIONS

	const sayElement = ({ edge, target }) => {
		const citedStandard = target.read('citedStandard');
		return {
			kind: 'element',
			identifier: target.read('citedIdentifier'),
			standard: edge.read('standardIsNull') ? null : edge.read('standard') && citedStandard,
			name: edge.read('name'),
			linkageStatus: edge.read('linkageStatus'),
		};
	};
	const sayByReferenceKind = {
		element: sayElement,
		orphan: sayElement,
		standardWholesale: ({ target }) => ({ kind: 'standard-wholesale', standard: target.read('citedStandard') }),
		intermediate: ({ edge, target }) => ({ kind: 'intermediate', identifier: target.stableId, name: edge.read('name') }),
		artifact: ({ target }) => ({
			kind: 'artifact',
			identifier: sayIdentifier(target.stableId),
			name: target.read('name'),
			origin: target.read('origin'),
		}),
	};

	const rebuildCitation = ({ edge, target }) => ({
		role: edge.read('role'),
		...(target.role === 'DmeSubject'
			? { kind: 'subject', ref: target.stableId }
			: sayByReferenceKind[target.read('referenceKind')]({ edge, target })),
	});

	// --------------------------------------------------
	// WHO

	// A document names somebody by identifier or by name. The edge says who it is. When the two
	// don't fit, the edge's answer is given, and so the difference shows.
	const sayWho = ({ token, fromStableId, edgeTypeList }) => {
		const [found] = graph.follow({ fromStableId, edgeTypeList });
		if (!found) {
			return undefined;
		}
		const { stableId } = found.target;
		return [stableId, found.target.read('name')].includes(token) ? token : stableId;
	};

	return {
		...{ rebuildList, makeShared, sayIdentifier, sayWho },
		...{ rebuildEvent, rebuildCondition, rebuildValueDriver, rebuildResource, rebuildCitation },
	};
};

module.exports = { makeRebuilders };

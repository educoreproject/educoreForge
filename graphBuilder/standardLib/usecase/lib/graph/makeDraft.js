'use strict';

// Collects the nodes and edges of all use cases, until it is sure what each node is.
//
// Many use cases name the same actor, story or CEDS element, and each can say a part of it: one
// gives the name of an element, another only its ID. All of it goes to one node. Two that
// contradict each other are a fault.
//
//     addNode({ stableId, role, name, searchParts, carriedProperties, place })
//     addEdge({ edgeType, fromStableId, toStableId, edgeProperties, place })
//     noteFault(text)
//     finish()    { nodeList, edgeList, faultList }

const keepSaid = (factByName) =>
	Object.fromEntries(Object.entries(factByName).filter(([, fact]) => fact !== undefined));

const makeDraft = () => {
	const nodeByStableId = new Map();
	const edgeByText = new Map();
	const faultList = [];
	const noteFault = (text) => faultList.push(text);

	const mergeFacts = ({ known, said, stableId, place, knownPlace }) => {
		Object.entries(keepSaid(said))
			.filter(([factName, fact]) => factName in known && known[factName] !== fact)
			.forEach(([factName, fact]) =>
				noteFault(`${place}: the ${factName} of ${stableId} is "${fact}", but ${knownPlace} says "${known[factName]}"`),
			);
		return { ...keepSaid(said), ...known };
	};

	const addNode = ({ stableId, role, name, searchParts = {}, carriedProperties = {}, place }) => {
		const known = nodeByStableId.get(stableId) || { place, main: {}, searchParts: {}, carriedProperties: {} };
		const merge = (knownFacts, said) => mergeFacts({ known: knownFacts, said, stableId, place, knownPlace: known.place });
		nodeByStableId.set(stableId, {
			place: known.place,
			main: merge(known.main, { role, name }),
			searchParts: merge(known.searchParts, searchParts),
			carriedProperties: merge(known.carriedProperties, carriedProperties),
		});
	};

	// A story in several use cases leads to its actor once.
	const addEdge = ({ place, ...edge }) => {
		const edgeText = JSON.stringify(edge);
		if (!edgeByText.has(edgeText)) {
			edgeByText.set(edgeText, { ...edge, place });
		}
	};

	const finish = () => ({
		nodeList: [...nodeByStableId].map(([stableId, { main, ...others }]) => ({ stableId, ...main, ...others })),
		edgeList: [...edgeByText.values()],
		faultList,
	});

	return { addNode, addEdge, noteFault, finish };
};

module.exports = { makeDraft };

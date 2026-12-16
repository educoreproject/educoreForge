'use strict';

// Adds the actors and the interested parties of a use case. It gives memberByToken: a story names
// its actor by identifier or by name, and both lead to { stableId, name }.

const addCast = ({ document, caseStableId, caseName, sourceFileName, draft }) => {
	const { actors = [], interestedParties = [], primaryActor } = document;
	const memberByToken = new Map();

	const addMember = ({ member, name, listName, listPosition, edgeType, edgeProperties, carriedProperties }) => {
		const stableId = member.identifier || `usecase:actor/${caseName}/${listName}.${listPosition}`;
		const place = `${sourceFileName}.${listName}.${listPosition}`;
		draft.addNode({ stableId, role: 'DmeActor', name, carriedProperties, place });
		draft.addEdge({
			edgeType,
			fromStableId: caseStableId,
			toStableId: stableId,
			edgeProperties: { ...edgeProperties, listPosition },
			place,
		});
		// One without an identifier is found by its name only.
		[member.identifier, name].filter(Boolean).forEach((token) => memberByToken.set(token, { stableId, name }));
	};

	actors.forEach((member, listPosition) =>
		addMember({
			member,
			name: member.actor,
			listName: 'actors',
			listPosition,
			edgeType: 'HAS_ACTOR',
			edgeProperties: { role: member.role, interest: member.interest },
			carriedProperties: { actorKind: member.kind },
		}),
	);

	// The kind of a party is its part in this use case, so it goes on the edge.
	interestedParties.forEach((member, listPosition) =>
		addMember({
			member,
			name: member.party,
			listName: 'interestedParties',
			listPosition,
			edgeType: 'HAS_INTERESTED_PARTY',
			edgeProperties: { interest: member.interest, partyKind: member.kind },
		}),
	);

	if (primaryActor !== null) {
		const place = `${sourceFileName}.primaryActor`;
		const member = memberByToken.get(primaryActor);
		if (!member) {
			draft.noteFault(`${place}: ${primaryActor} is neither an actor nor an interested party of this use case`);
			return memberByToken;
		}
		draft.addEdge({ edgeType: 'HAS_PRIMARY_ACTOR', fromStableId: caseStableId, toStableId: member.stableId, place });
	}
	return memberByToken;
};

module.exports = { addCast };

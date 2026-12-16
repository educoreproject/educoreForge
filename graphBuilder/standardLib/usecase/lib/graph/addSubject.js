'use strict';

// Adds what a use case is about, with what that is made of. It gives { stableId, tokenList }: a
// story can name the subject as its actor, by any of these.

const addSubject = ({ document, caseStableId, caseName, sourceFileName, draft, addSharedThing, addCitations }) => {
	const isOnlyText = typeof document.subject === 'string';
	const statement = isOnlyText ? { name: document.subject } : document.subject;
	const place = `${sourceFileName}.subject`;

	const { stableId, definition, statedInline, isDefinedHere } = addSharedThing({
		kind: 'subject',
		statement,
		ownStableId: `usecase:subject/${caseName}/subject`,
		place,
	});
	const statedForm = statedInline ? 'inline' : 'ref';
	draft.addEdge({
		edgeType: 'HAS_SUBJECT',
		fromStableId: caseStableId,
		toStableId: stableId,
		edgeProperties: { subjectForm: isOnlyText ? 'string' : statedForm },
		place,
	});

	if (isDefinedHere) {
		const { constituents = [], comprises, governs } = definition;
		constituents.forEach((constituent, listPosition) => {
			// It may be the subject of another use case, or only be named here.
			draft.addNode({ stableId: constituent, role: 'DmeSubject', place });
			draft.addEdge({
				edgeType: 'HAS_CONSTITUENT',
				fromStableId: stableId,
				toStableId: constituent,
				edgeProperties: { listPosition },
				place,
			});
		});
		const addOwn = ({ citationList, edgeType, listName }) =>
			addCitations({
				citationList,
				edgeType,
				fromStableId: stableId,
				ownIdStart: `${caseName}/subject.${listName}`,
				place: `${place}.${listName}`,
			});
		addOwn({ citationList: comprises, edgeType: 'COMPRISES', listName: 'comprises' });
		addOwn({ citationList: governs, edgeType: 'GOVERNS', listName: 'governs' });
	}

	return { stableId, tokenList: [stableId, definition.name].filter(Boolean) };
};

module.exports = { addSubject };

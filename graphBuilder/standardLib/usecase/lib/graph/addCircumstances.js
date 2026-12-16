'use strict';

// Adds what starts a use case, what it assumes and guarantees, and why it is worth doing.

const addCircumstances = ({ document, caseStableId, caseName, sourceFileName, draft, addSharedThing }) => {
	const { triggeredBy, assumes = [], guarantees = [], valueDrivers = [] } = document;

	const addOne = ({ kind, statement, sitePart, edgeType, edgeProperties }) => {
		const place = `${sourceFileName}.${sitePart}`;
		const ownStableId = `usecase:${kind}/${caseName}/${sitePart}`;
		const { stableId, statedInline } = addSharedThing({ kind, statement, ownStableId, place });
		draft.addEdge({
			edgeType,
			fromStableId: caseStableId,
			toStableId: stableId,
			edgeProperties: { ...edgeProperties, statedInline },
			place,
		});
	};

	addOne({ kind: 'event', statement: triggeredBy, sitePart: 'triggeredBy', edgeType: 'TRIGGERED_BY' });

	assumes.forEach((statement, listPosition) =>
		addOne({
			kind: 'condition',
			statement,
			sitePart: `assumes.${listPosition}`,
			edgeType: 'ASSUMES',
			edgeProperties: { listPosition },
		}),
	);
	guarantees.forEach(({ role, condition }, listPosition) =>
		addOne({
			kind: 'condition',
			statement: condition,
			sitePart: `guarantees.${listPosition}`,
			edgeType: 'GUARANTEES',
			edgeProperties: { role, listPosition },
		}),
	);
	valueDrivers.forEach(({ notes, valueDriver }, listPosition) =>
		addOne({
			kind: 'valueDriver',
			statement: valueDriver,
			sitePart: `valueDrivers.${listPosition}`,
			edgeType: 'ALIGNS_WITH',
			edgeProperties: { notes, listPosition },
		}),
	);
};

module.exports = { addCircumstances };

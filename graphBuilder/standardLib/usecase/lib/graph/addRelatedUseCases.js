'use strict';

// Adds the edges between use cases. When one says that it is the parent of another and the other
// doesn't say that it is a child, the edge back is added too, and says that it was derived.

const relationships = require('./relationships.json');

const addRelatedUseCases = ({ useCaseList, draft }) => {
	const statementList = useCaseList.flatMap(({ sourceFileName, document: { id, relatedUseCases = [] } }) =>
		relatedUseCases.map(({ useCase, relationship, notes }, listPosition) => ({
			fromStableId: id,
			toStableId: useCase,
			relationship,
			edgeProperties: { edgeOrigin: 'declared', listPosition, notes },
			place: `${sourceFileName}.relatedUseCases.${listPosition}`,
		})),
	);

	const isDeclared = (wanted) =>
		statementList.some(
			({ fromStableId, toStableId, relationship }) =>
				fromStableId === wanted.fromStableId && toStableId === wanted.toStableId && relationship === wanted.relationship,
		);

	const addRelated = ({ relationship, ...edge }) =>
		draft.addEdge({ ...edge, edgeType: relationships[relationship].edgeType });

	statementList.forEach((statement) => {
		const { fromStableId, toStableId, relationship, place } = statement;
		if (!relationships[relationship]) {
			draft.noteFault(`${place}: nobody has said what the relationship ${relationship} means`);
			return;
		}
		addRelated(statement);

		const derived = {
			fromStableId: toStableId,
			toStableId: fromStableId,
			relationship: relationships[relationship].inverse,
			edgeProperties: { edgeOrigin: 'derivedInverse' },
			place,
		};
		if (derived.relationship && !isDeclared(derived)) {
			addRelated(derived);
		}
	});
};

module.exports = { addRelatedUseCases };

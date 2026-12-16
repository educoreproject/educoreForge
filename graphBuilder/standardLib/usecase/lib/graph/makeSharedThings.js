'use strict';

// Makes the nodes of the things that use cases share (sharedKinds.json).
//
// A use case says what such a thing is, or refers to it: { "ref": "cond:data-is-complete" }. What it
// refers to can be in any other use case, so all of them are looked through first.
//
//     addSharedThing({ kind, statement, ownStableId, place })
//         ->  { stableId, definition, statedInline, isDefinedHere }
//
// ownStableId is for a thing without an identifier, which only its own use case can mean.
// isDefinedHere is true in one place for each thing. There, what the thing leads to is added.

const sharedKinds = require('./sharedKinds.json');

// Every thing in the use case that says or refers to a shared one: [kind, statement].
const listStatements = ({ subject, triggeredBy, assumes = [], guarantees = [], valueDrivers = [], scenario }) => {
	const storyList = scenario.map(({ story }) => story).filter((story) => story);
	return [
		['subject', subject],
		['event', triggeredBy],
		...assumes.map((condition) => ['condition', condition]),
		...guarantees.map(({ condition }) => ['condition', condition]),
		...valueDrivers.map(({ valueDriver }) => ['valueDriver', valueDriver]),
		...storyList.map((story) => ['story', story]),
		...storyList.flatMap(({ serves = [] }) => serves.map((valueDriver) => ['valueDriver', valueDriver])),
	];
};

const makeSharedThings = ({ useCaseList, draft }) => {
	const definitionByName = new Map();
	const nameOf = ({ kind, identifier }) => `${kind} ${identifier}`;

	useCaseList.forEach(({ sourceFileName, document }) =>
		listStatements(document)
			.filter(([, { identifier }]) => identifier)
			.forEach(([kind, definition]) => {
				const name = nameOf({ kind, identifier: definition.identifier });
				const known = definitionByName.get(name) || definition;
				if (JSON.stringify(known) !== JSON.stringify(definition)) {
					draft.noteFault(`${sourceFileName}: another use case says something else of the ${name}`);
				}
				definitionByName.set(name, known);
			}),
	);

	const addSharedThing = ({ kind, statement, ownStableId, place }) => {
		const { role, nameFieldName, fieldNameByPropertyName } = sharedKinds[kind];
		const identifier = statement.ref || statement.identifier;
		if (statement.ref && Object.keys(statement).length > 1) {
			draft.noteFault(`${place}: beside the ref to ${identifier} nothing else can be said of the ${kind}`);
		}
		const definition = identifier ? definitionByName.get(nameOf({ kind, identifier })) : statement;
		if (!definition) {
			draft.noteFault(`${place}: no use case says what the ${kind} ${identifier} is`);
			return { stableId: identifier, definition: {}, statedInline: false, isDefinedHere: false };
		}

		const stableId = identifier || ownStableId;
		draft.addNode({
			stableId,
			role,
			name: definition[nameFieldName],
			carriedProperties: Object.fromEntries(
				Object.entries(fieldNameByPropertyName).map(([propertyName, fieldName]) => [propertyName, definition[fieldName]]),
			),
			place,
		});
		return { stableId, definition, statedInline: !statement.ref, isDefinedHere: definition === statement };
	};

	return { addSharedThing };
};

module.exports = { makeSharedThings };

'use strict';

// Adds one use case: its node, and everything it leads to.

const { addCast } = require('./addCast');
const { addCircumstances } = require('./addCircumstances');
const { addResources } = require('./addResources');
const { addScenario } = require('./addScenario');
const { addSubject } = require('./addSubject');

const addUseCaseNode = ({ document, sourceFileName, formatVersion, draft }) => {
	const { id, shortName, longName, level, scope, frequency, orderingAsserted, primaryActor, openIssues, keyConcepts } = document;
	draft.addNode({
		stableId: id,
		role: 'DmeUseCase',
		name: longName,
		searchParts: { shortName },
		carriedProperties: {
			shortName,
			level,
			scope,
			frequency,
			orderingAsserted,
			editorialExplanation: document.$explanation,
			openIssuesJson: openIssues && JSON.stringify(openIssues),
			keyConceptsJson: keyConcepts && JSON.stringify(keyConcepts),
			primaryActorIsNull: primaryActor === null ? true : undefined,
			primaryActorToken: primaryActor ?? undefined,
			formatVersion,
			formatVersionSource: 'schemaId',
			sourceFileName,
		},
		place: sourceFileName,
	});
};

const addUseCase = ({ document, sourceFileName, formatVersion, draft, addSharedThing, addCitations }) => {
	const caseStableId = document.id;
	// uc:my-case is my-case in the IDs of what has no identifier of its own.
	const caseName = caseStableId.replace(/^uc:/, '');
	const given = { document, caseStableId, caseName, sourceFileName, draft, addSharedThing, addCitations };

	addUseCaseNode({ document, sourceFileName, formatVersion, draft });
	const memberByToken = addCast(given);
	const subject = addSubject(given);
	addCircumstances(given);
	addResources({
		resourceList: document.resources,
		fromStableId: caseStableId,
		ownIdStart: `${caseName}/resources`,
		place: `${sourceFileName}.resources`,
		draft,
	});

	addCitations({
		citationList: document.governs,
		edgeType: 'GOVERNS',
		fromStableId: caseStableId,
		ownIdStart: `${caseName}/governs`,
		place: `${sourceFileName}.governs`,
	});
	// The kind of these edges depends on what is required.
	addCitations({
		citationList: document.sourceDataRequired,
		fromStableId: caseStableId,
		ownIdStart: `${caseName}/sourceDataRequired`,
		place: `${sourceFileName}.sourceDataRequired`,
	});
	addScenario({ ...given, memberByToken, subject });
};

module.exports = { addUseCase };

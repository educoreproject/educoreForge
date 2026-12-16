'use strict';

const perStandardLabel = 'CedsOntology';

// Makes the nodes that aren't part of the data model: the words the ontology is written with, and what is recorded about
// a term, which is its changes and its restrictions.
const makeRecords = ({ graphKit }) => {
	const makeRecordsOf = ({ term, ownerCedsId, recordList, role, edgeType, what }) => {
		recordList.forEach((record, sequence) => {
			const stableId = `${term.iri}#${what.pathName}/${sequence}`;
			graphKit.makeNode({
				role,
				perStandardLabel,
				stableId,
				name: `${ownerCedsId} ${what.noun} ${sequence}`,
				structural: { parentId: term.iri, path: `${ownerCedsId}.${what.pathName}[${sequence}]` },
				carriedProperties: { sequence, ownerCedsId, ...record },
				origin: term.iri,
			});
			graphKit.addEdge({ edgeType, fromStableId: term.iri, toStableId: stableId, origin: term.iri });
		});
	};

	const makeTermRecords = ({ term, ownerCedsId }) => {
		makeRecordsOf({
			term,
			ownerCedsId,
			recordList: term.editHistory,
			role: 'DmeEditHistoryEntry',
			edgeType: 'HAS_EDIT_HISTORY',
			what: { pathName: 'editHistory', noun: 'change' },
		});
		makeRecordsOf({
			term,
			ownerCedsId,
			recordList: term.restrictionList,
			role: 'DmeRestriction',
			edgeType: 'HAS_RESTRICTION',
			what: { pathName: 'restriction', noun: 'restriction' },
		});
	};

	// CEDS gives these words no ID, so they get one that says so.
	const makeVocabularyTerm = (term) => {
		const { iri, elementName, name, description, domainIriList, rangeIriList, carriedProperties } = term;
		const localName = iri.split(/[#/]/).pop();
		const cedsId = `VT${localName}`;
		graphKit.makeNode({
			role: 'DmeVocabularyTerm',
			perStandardLabel,
			stableId: iri,
			name,
			description,
			structural: { parentId: graphKit.rootStableId, path: `CEDS.vocabulary.${localName}` },
			carriedProperties: {
				...carriedProperties,
				cedsId,
				cedsIdIsMinted: true,
				isMetaVocabulary: true,
				sourceElementName: elementName,
				localName,
				...(domainIriList.length > 0 && { allDomainIds: domainIriList, domainId: domainIriList[0] }),
				...(rangeIriList.length > 0 && { vocabularyRangeRefs: rangeIriList }),
			},
			origin: iri,
		});
		graphKit.addEdge({ edgeType: 'HAS_SUPPORT', fromStableId: graphKit.rootStableId, toStableId: iri, origin: iri });
		makeTermRecords({ term, ownerCedsId: cedsId });
	};

	return { makeTermRecords, makeVocabularyTerm };
};

module.exports = { makeRecords };

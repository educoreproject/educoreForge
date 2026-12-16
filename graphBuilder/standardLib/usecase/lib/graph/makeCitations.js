'use strict';

// Adds what a use case cites, and the edges that lead to it.
//
//     addCitations({ citationList, edgeType, fromStableId, ownIdStart, place })
//
// A citation can be of an element of another standard, of a whole standard, or of something of the
// use cases' own: a subject, an artifact, data that one step makes for the next, or an orphan, an
// element that no standard has. What is another standard's only gets a reference node here. The
// bridge links it to that standard.

// By what is cited, where the kind of edge depends on it.
const requirementEdgeTypeByReferenceKind = {
	element: 'REQUIRES',
	standardWholesale: 'REQUIRES_STANDARD',
	orphan: 'REQUIRES_ORPHAN',
	artifact: 'REQUIRES_ARTIFACT',
};

const idPlace = '{id}';

const referenceKindOf = ({ kind, linkageStatus }) => {
	if (kind === 'standard-wholesale') {
		return 'standardWholesale';
	}
	return kind === 'element' && linkageStatus === 'orphan' ? 'orphan' : kind;
};

// The registry says how a standard's short identifiers are written out. The node's ID has the short
// form, and what it cites is the long one, so that both ways to write it are one node.
const writeBothForms = ({ identifier, registryEntry }) => {
	const { shorthandPattern, shorthandExpansion } = registryEntry;
	if (!shorthandPattern) {
		return { shortForm: identifier, longForm: identifier };
	}
	const [longStart] = shorthandExpansion.split(idPlace);
	return {
		shortForm: identifier.startsWith(longStart) ? identifier.slice(longStart.length) : identifier,
		longForm: new RegExp(shorthandPattern).test(identifier) ? shorthandExpansion.replace(idPlace, identifier) : identifier,
	};
};

const makeCitations = ({ resolutionRegistry, draft }) => {
	// --------------------------------------------------
	// WHAT IS CITED: a node for each reference kind

	const describeStandard = ({ citation: { standard }, registryEntry }) => ({
		stableId: `usecase:ref/${standard}`,
		role: 'DmeExternalReference',
		name: standard,
		carriedProperties: { citedStandard: standard, resolutionAnchor: registryEntry.anchor },
	});

	const describeElement = ({ citation, registryEntry }) => {
		const { standard, identifier, name, linkageStatus = 'linked' } = citation;
		const { shortForm, longForm } = writeBothForms({ identifier, registryEntry });
		return {
			stableId: `usecase:ref/${standard}/${shortForm}`,
			role: 'DmeExternalReference',
			name: name?.trim(),
			carriedProperties: {
				citedStandard: standard,
				citedIdentifier: identifier,
				citedStableId: longForm,
				resolutionAnchor: registryEntry.anchor,
				linkageStatus,
			},
		};
	};

	const describeOrphan = ({ citation: { identifier, name, linkageStatus } }) => ({
		stableId: identifier,
		role: 'DmeDataReference',
		name: name?.trim(),
		carriedProperties: { citedIdentifier: identifier, linkageStatus },
	});

	const describeIntermediate = ({ citation: { identifier, name } }) => ({
		stableId: identifier,
		role: 'DmeDataReference',
		name: name?.trim(),
	});

	// Artifacts without an identifier are the same when they have the same name.
	const artifactIdByName = new Map();
	const describeArtifact = ({ citation: { identifier, name, origin }, ownStableId }) => {
		const stableId = identifier || artifactIdByName.get(name) || ownStableId;
		artifactIdByName.set(name, stableId);
		return { stableId, role: 'DmeDataReference', name, carriedProperties: { origin } };
	};

	const describeByReferenceKind = {
		standardWholesale: describeStandard,
		element: describeElement,
		orphan: describeOrphan,
		intermediate: describeIntermediate,
		artifact: describeArtifact,
	};

	// --------------------------------------------------
	// ONE CITATION

	const addCited = ({ citation, referenceKind, ownStableId, place }) => {
		// A subject is made where it is said what it is.
		if (referenceKind === 'subject') {
			return citation.ref;
		}
		const describe = describeByReferenceKind[referenceKind];
		const isOfStandard = ['element', 'standardWholesale'].includes(referenceKind);
		const registryEntry = resolutionRegistry[citation.standard];
		if (!describe || (isOfStandard && !registryEntry)) {
			const unknown = describe ? `the standard ${citation.standard}` : `the kind ${citation.kind}`;
			draft.noteFault(`${place}: nobody has said how to cite ${unknown}`);
			return undefined;
		}
		const node = describe({ citation, registryEntry, ownStableId });
		draft.addNode({ ...node, carriedProperties: { referenceKind, ...node.carriedProperties }, place });
		return node.stableId;
	};

	// The edge keeps the words of this citation, because another can cite the same thing in others.
	const describeEdge = ({ citation, listPosition }) => {
		const { kind, role, name, linkageStatus, standard } = citation;
		return {
			role,
			listPosition,
			name: kind === 'artifact' ? undefined : name,
			linkageStatus,
			standard: kind === 'element' && standard ? standard : undefined,
			standardIsNull: kind === 'element' && standard === null ? true : undefined,
		};
	};

	const addCitations = ({ citationList = [], edgeType, fromStableId, ownIdStart, place }) =>
		citationList.forEach((citation, listPosition) => {
			const referenceKind = referenceKindOf(citation);
			const citationPlace = `${place}.${listPosition}`;
			const toStableId = addCited({
				citation,
				referenceKind,
				ownStableId: `usecase:artifact/${ownIdStart}.${listPosition}`,
				place: citationPlace,
			});
			draft.addEdge({
				edgeType: edgeType || requirementEdgeTypeByReferenceKind[referenceKind],
				fromStableId,
				toStableId,
				edgeProperties: describeEdge({ citation, listPosition }),
				place: citationPlace,
			});
		});

	return { addCitations };
};

module.exports = { makeCitations };

'use strict';

const makeReadTerm = require('./readTerm');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ vocabulary, standardSource, vocabularyProfile }) => {
		const makeTermNode = ({ term, graphKit }) => {
			const ownerName = term.ownerName || standardSource;
			graphKit.makeNode({
				role: term.role,
				perStandardLabel: vocabularyProfile.perStandardLabelByRole[term.role],
				stableId: term.termId,
				name: term.name,
				description: term.description,
				structural: {
					parentId: term.ownerId || graphKit.rootStableId,
					path: term.isOwnedKind ? `${ownerName}.${term.name}` : term.name,
					owningName: term.isOwnedKind ? ownerName : undefined,
				},
				carriedProperties: term.carriedProperties,
				origin: term.termId,
			});
		};

		const makeTermEdges = ({ term, graphKit }) => {
			term.edgeRequestList.forEach(({ rule, targetId }) => {
				const [fromStableId, toStableId] =
					rule.direction === 'fromTarget' ? [targetId, term.termId] : [term.termId, targetId];
				graphKit.addEdge({
					edgeType: rule.edgeType,
					fromStableId,
					toStableId,
					edgeProperties: rule.edgeProperties,
					origin: `${term.termId} ${rule.statementName}`,
				});
			});
		};

		// The root holds every class, each property without a class, and each option set that no property uses.
		const isHeldByRoot = ({ term, usedOptionSetIdSet }) => {
			const isHeldByRole = {
				DmeClass: () => true,
				DmeProperty: () => !term.ownerId,
				DmeOptionSet: () => !usedOptionSetIdSet.has(term.termId),
				DmeOptionValue: () => false,
			};
			return isHeldByRole[term.role]();
		};

		const walkVocabulary = ({ nativeEntryList, graphKit }) => {
			const { readTerm } = makeReadTerm({ vocabularyProfile, nativeEntryList });
			const termList = nativeEntryList.map(readTerm);
			const usedOptionSetIdSet = new Set(
				termList
					.flatMap((term) => term.edgeRequestList)
					.filter(({ rule }) => rule.edgeType === 'HAS_OPTION_SET')
					.map(({ targetId }) => targetId)
			);

			termList.forEach((term) => {
				makeTermNode({ term, graphKit });
				makeTermEdges({ term, graphKit });
			});
			termList
				.filter((term) => isHeldByRoot({ term, usedOptionSetIdSet }))
				.forEach(({ role, termId }) =>
					graphKit.addEdge({
						edgeType: vocabulary.rootEdgeTypeFor({ role }),
						fromStableId: graphKit.rootStableId,
						toStableId: termId,
						origin: termId,
					})
				);
		};

		return { walkVocabulary };
	};

module.exports = moduleFunction({ moduleName });

'use strict';

// CEDS is only a target. Other standards name its terms in three ways:
//     ceds:P001075                     a term, by its ID
//     ceds:000113                      an option set, by its number
//     ceds:000113#Assistantships       one value of an option set, by its notation (or 000113/#...)

const bridgeFacts = require('./bridgeFacts.json');

const termAddressStart = 'https://w3id.org/CEDStandards/terms/';
const optionSetPattern = /^ceds:(\d{6})$/;
const optionValuePattern = /^ceds:(\d{6})\/?#(.+)$/;
const termPattern = /^ceds:((?:P|C|NI)\d+)$/;

const nameValue = ({ optionSetStableId, notation }) => `${optionSetStableId}\n${notation}`;

const makeTargetFinder = ({ block, pluginLib }) => {
	const { edgeList } = pluginLib.readLinks({ block, edgeTypeList: ['HAS_VALUE'] });
	const stableIdByValueName = new Map(
		edgeList.map(({ fromStableId, toStableId }) => {
			const { notation } = block.nodeByStableId.get(toStableId).propertyByName;
			return [nameValue({ optionSetStableId: fromStableId, notation }), toStableId];
		}),
	);

	return (statedTarget) => {
		const [, valueSetNumber, notation] = statedTarget.match(optionValuePattern) || [];
		if (notation) {
			const optionSetStableId = `${termAddressStart}C${valueSetNumber}`;
			return stableIdByValueName.get(nameValue({ optionSetStableId, notation })) || null;
		}
		const [, optionSetNumber] = statedTarget.match(optionSetPattern) || [];
		const [, termId] = statedTarget.match(termPattern) || [];
		const stableId = `${termAddressStart}${optionSetNumber ? `C${optionSetNumber}` : termId}`;
		return block.nodeByStableId.has(stableId) ? stableId : null;
	};
};

const moduleFunction =
	() =>
	({ pluginLib }) => {
		const resolveStatedTarget = ({ statedTargetList, block }, callback) => {
			const findTarget = makeTargetFinder({ block, pluginLib });
			callback('', { targetStableIdList: statedTargetList.map(findTarget) });
		};

		return pluginLib.makeListedBridge({
			bridgeFacts,
			subjectIdListByFileName: {},
			changes: { resolveStatedTarget },
		});
	};

module.exports = moduleFunction();

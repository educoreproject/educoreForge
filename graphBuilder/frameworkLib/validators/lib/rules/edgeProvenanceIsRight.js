'use strict';

const rule = ({ settings: { allowedProvenanceTierList }, report }) => {
	const checkLine = ({ line, where }) => {
		if (line.kind !== 'edge') {
			return;
		}
		const { provenanceTier = [] } = line.properties;
		if (provenanceTier.length !== 1 || !allowedProvenanceTierList.includes(provenanceTier[0])) {
			report({ detail: `It has ${JSON.stringify(provenanceTier)}, and may have ${allowedProvenanceTierList.join(' or ')}.`, where });
		}
	};

	return { checkLine };
};

module.exports = rule;

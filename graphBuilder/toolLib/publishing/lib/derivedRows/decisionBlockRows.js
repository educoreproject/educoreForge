'use strict';

// The derived rows of one decision block: a machine's block is JSON and begins with '{'; a person's
// set is a table. Gives { error, blockFormRow, assertionRowList, abstentionRowList }.

const { readJson } = require('./rowValues');
const { machineDecisionRows } = require('./machineDecisionRows');
const { setDecisionRows } = require('./setDecisionRows');

const machineBlockStart = '{';

const decisionBlockRows = ({ decisionBlockHash, decisionBuffer }) => {
	const frozenText = decisionBuffer.toString('utf8');
	if (!frozenText.startsWith(machineBlockStart)) {
		return setDecisionRows({ decisionBlockHash, frozenText });
	}
	const { error, parsed: block } = readJson({ jsonText: frozenText, doing: `decision block ${decisionBlockHash}` });
	if (error) {
		return { error };
	}
	if (!block.header || typeof block.header !== 'object' || !Array.isArray(block.decisionRecordList)) {
		return { error: `decision block ${decisionBlockHash} has no header and decisionRecordList` };
	}
	return machineDecisionRows({ decisionBlockHash, block });
};

module.exports = { decisionBlockRows };

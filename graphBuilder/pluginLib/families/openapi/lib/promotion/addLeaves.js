'use strict';

const escapePointer = require('../escapePointer');

// One statement for each single value inside a piece of JSON, at its JSON pointer. What is empty is a value too.
const addLeaves = ({ statements, place: { schemaName, pointer }, content }) => {
	const memberNameList = content !== null && typeof content === 'object' ? Object.keys(content) : [];
	if (memberNameList.length === 0) {
		statements.addValue({ schemaName, pointer, value: content });
		return;
	}
	memberNameList.forEach((memberName) =>
		addLeaves({
			statements,
			place: { schemaName, pointer: `${pointer}/${escapePointer(memberName)}` },
			content: content[memberName],
		})
	);
};

module.exports = addLeaves;

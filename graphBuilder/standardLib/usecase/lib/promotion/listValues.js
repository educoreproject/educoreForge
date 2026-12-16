'use strict';

// Every single value of a document, with its JSON pointer: [{ pointer, value }]. An empty list or
// object is a value too. A member that is undefined isn't there.

const escapePointer = (memberName) => memberName.replaceAll('~', '~0').replaceAll('/', '~1');

const listValues = ({ value, pointer = '' }) => {
	if (value === undefined) {
		return [];
	}
	const memberList = value !== null && typeof value === 'object' ? Object.entries(value) : [];
	return memberList.length === 0
		? [{ pointer, value }]
		: memberList.flatMap(([memberName, member]) =>
				listValues({ value: member, pointer: `${pointer}/${escapePointer(memberName)}` }),
			);
};

module.exports = { listValues };

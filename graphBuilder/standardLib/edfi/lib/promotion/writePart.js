'use strict';

// Writes what a MetaEd file says of one part as statements: writePart({ part, fileName }).
//
// A part is a construct, a property or an option, with the list of what is said of it. Constructs
// and options have their place already. A property's place has its role in it, and that is said after
// its name.

const { placeOfProperty, sayOne, sayMember, sayMerge } = require('./statementForms');

const associationTypeList = ['association', 'associationSubclass'];

const placeProperty = ({ owner, localName, type, sayingList }) => {
	const objectOf = (wanted) => sayingList.find(({ predicate }) => predicate === wanted)?.object;
	// The two entities that an association joins are written like properties, but without an annotation.
	const isJoined = associationTypeList.includes(owner.type) && type === 'domainEntity' && !objectOf('annotation');
	const propertyType = isJoined ? 'definingDomainEntity' : type;
	return {
		place: placeOfProperty({ ownerPlace: owner.place, localName, roleName: objectOf('roleName') }),
		sayingList: [{ predicate: 'propertyType', object: propertyType, lineNumber: sayingList[0]?.lineNumber }, ...sayingList],
	};
};

const writePart = ({ part, fileName }) => {
	const { place, sayingList } = part.owner ? placeProperty(part) : part;
	return sayingList.flatMap(({ member, merge, predicate, object, lineNumber }) => {
		const sourceLocation = `${fileName}, line ${lineNumber}`;
		if (member) {
			return sayMember({ place, ...member, sourceLocation });
		}
		return merge ? sayMerge({ place, ...merge, sourceLocation }) : sayOne({ place, predicate, object, sourceLocation });
	});
};

module.exports = { writePart };

'use strict';

// Writes what a MetaEd file says of one part as statements: writePart({ part, fileName }).
//
// A part is a construct, a property or an option, with the list of what is said of it. Constructs
// and options have their place already. A property's place has its role in it, and that is said after
// its name.

const constructTypeFacts = require('../graph/constructTypes.json');
const { referenceByPropertyType } = require('../graph/references.json');
const { placeOfProperty, sayOne, sayMember, sayMerge, sayPartOf, sayLeadsTo } = require('./statementForms');

const associationTypeList = ['association', 'associationSubclass'];

// --------------------------------------------------
// WHAT A PART LEADS TO: [{ family, constructName }]

const listLeadsOfConstruct = ({ type, sayingList }) => {
	const { baseFamily, extendedFamily } = constructTypeFacts[type];
	const familyByPredicate = { basedOn: baseFamily, extends: extendedFamily, subdomainOf: 'domain' };
	return sayingList
		.filter(({ predicate }) => familyByPredicate[predicate])
		.map(({ predicate, object }) => ({ family: familyByPredicate[predicate], constructName: object.split('.').at(-1) }));
};

const listLeadsOfProperty = ({ propertyType, leadsToName }) => {
	const reference = referenceByPropertyType[propertyType];
	return reference ? [{ family: reference.family, constructName: leadsToName }] : [];
};

// --------------------------------------------------
// A PROPERTY

const describeProperty = ({ owner, localName, type, sayingList, leadsToName }) => {
	const objectOf = (wanted) => sayingList.find(({ predicate }) => predicate === wanted)?.object;
	// The two entities that an association joins are written like properties, but without an annotation.
	const isJoined = associationTypeList.includes(owner.type) && type === 'domainEntity' && !objectOf('annotation');
	const propertyType = isJoined ? 'definingDomainEntity' : type;
	return {
		place: placeOfProperty({ ownerPlace: owner.place, localName, roleName: objectOf('roleName') }),
		ownerPlace: owner.place,
		sayingList: [{ predicate: 'propertyType', object: propertyType, lineNumber: sayingList[0]?.lineNumber }, ...sayingList],
		leadList: listLeadsOfProperty({ propertyType, leadsToName }),
	};
};

const describeOther = ({ place, ownerPlace, type, sayingList }) => ({
	...{ place, ownerPlace, sayingList },
	leadList: type ? listLeadsOfConstruct({ type, sayingList }) : [],
});

// --------------------------------------------------
// ALL OF IT

const writePart = ({ part, fileName }) => {
	const { place, ownerPlace, sayingList, leadList } = part.owner ? describeProperty(part) : describeOther(part);
	const locationOf = ({ lineNumber }) => `${fileName}, line ${lineNumber}`;

	const writeSaying = ({ member, merge, predicate, object, lineNumber }) => {
		const sourceLocation = locationOf({ lineNumber });
		if (member) {
			return sayMember({ place, ...member, sourceLocation });
		}
		return merge ? sayMerge({ place, ...merge, sourceLocation }) : sayOne({ place, predicate, object, sourceLocation });
	};

	const sourceLocation = locationOf(sayingList[0] || {});
	return [
		...sayingList.flatMap(writeSaying),
		sayPartOf({ place, ownerPlace, sourceLocation }),
		...leadList.map((lead) => sayLeadsTo({ place, ...lead, sourceLocation })),
	];
};

module.exports = { writePart };

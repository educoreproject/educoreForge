'use strict';

// Finds the construct that a name in the model means, and gives its stableId.
//
// A name alone doesn't say which type it is of: "domain entity Student" may be a domain entity, a
// subclass of one or an abstract one. references.json has the types of each such family. A name
// that nothing in the model has is a fault, kept in faultList.

const { constructTypeListByFamily, memberFamilyList } = require('./references.json');
const { stableIdOfConstruct, placeOf } = require('./constructIdentity');

const makeConstructFinder = ({ constructList }) => {
	const constructByStableId = new Map(constructList.map((construct) => [stableIdOfConstruct(construct), construct]));
	const foundStableIdSet = new Set();
	const faultList = [];

	const findInFamilies = ({ familyList, constructName }) =>
		familyList
			.flatMap((family) => constructTypeListByFamily[family])
			.map((constructType) => constructByStableId.get(stableIdOfConstruct({ constructType, constructName })))
			.find((construct) => construct);

	const noteMissing = ({ family, constructName, fromConstruct }) => {
		faultList.push(`${placeOf(fromConstruct)}: ${fromConstruct.constructName} refers to the ${family} ${constructName}, which is nowhere in the model`);
	};

	// Both give the stableId, or undefined after a fault. What findConstruct found is kept in
	// foundStableIdSet. Being listed as a member of a domain doesn't count.
	const findConstruct = ({ family, constructName, fromConstruct }) => {
		const found = findInFamilies({ familyList: [family], constructName });
		if (!found) {
			noteMissing({ family, constructName, fromConstruct });
			return undefined;
		}
		const stableId = stableIdOfConstruct(found);
		foundStableIdSet.add(stableId);
		return stableId;
	};

	// A domain may list an association as a domain entity, and some do. So a member is looked for
	// by its name in all families, and those that are listed as something else are reported.
	const misnamedMemberList = [];

	const findMember = ({ family, constructName, fromConstruct }) => {
		const found = findInFamilies({ familyList: memberFamilyList, constructName });
		if (!found) {
			noteMissing({ family, constructName, fromConstruct });
			return undefined;
		}
		if (!constructTypeListByFamily[family].includes(found.constructType)) {
			misnamedMemberList.push(`${fromConstruct.constructName} lists the ${found.constructType} ${constructName} as ${family}`);
		}
		return stableIdOfConstruct(found);
	};

	return { findConstruct, findMember, foundStableIdSet, faultList, misnamedMemberList };
};

module.exports = { makeConstructFinder };

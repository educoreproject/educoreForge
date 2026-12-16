'use strict';

const isTextList = (candidate) =>
	Array.isArray(candidate) && candidate.every((member) => typeof member === 'string' && member !== '');

// enumNames[i] is the readable name of enum[i].
const makeReadOptionList = ({ enumMemberRepeatList }) => {
	const isExpectedRepeat = ({ memberText, place }) =>
		enumMemberRepeatList.some((repeat) => repeat.enumObjectPointer === place && repeat.memberText === memberText);

	// A member that is there twice, and isn't in the profile's list, gets one ID twice. The graph kit refuses that.
	return ({ shape, place, enumLocator }) => {
		const { enum: memberTextList, enumNames: enumNameList } = shape;
		if (memberTextList === undefined && enumNameList === undefined) {
			return {};
		}
		if (!isTextList(memberTextList)) {
			return { faultList: [`${place}/enum: it is not a list of texts`] };
		}
		if (enumNameList !== undefined && !(isTextList(enumNameList) && enumNameList.length === memberTextList.length)) {
			return { faultList: [`${place}/enumNames: it doesn't give one name for each member of enum`] };
		}
		if (enumNameList !== undefined && new Set(memberTextList).size < memberTextList.length) {
			return { faultList: [`${place}/enum: a member is there twice, and enumNames gives it two names`] };
		}
		const memberList = memberTextList
			.map((memberText, index) => ({ memberText, ...(enumNameList && { enumName: enumNameList[index] }) }))
			.filter(
				({ memberText }, index) =>
					memberTextList.indexOf(memberText) === index || !isExpectedRepeat({ memberText, place })
			);
		return { enumList: [{ enumLocator, memberList }] };
	};
};

module.exports = makeReadOptionList;

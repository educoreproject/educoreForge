'use strict';

// Compares one object with a field list, and returns what is wrong with it.
// The validators use it on every external structure, pluginCaller on every plugin's result.

const { fieldTypes, memberTypes } = require('./fieldTypes');
const { wordsByPattern } = require('./patternWords.json');

// --------------------------------------------------
// WORDS FOR A PERSON

const longestShownText = 80;

const isShort = (list) => list.length <= 3 && list.every((member) => member === null || typeof member !== 'object');

const showValue = (value) => {
	if (Array.isArray(value)) {
		return isShort(value) ? `[${value.map(showValue).join(', ')}]` : `a list of ${value.length}`;
	}
	if (value !== null && typeof value === 'object') {
		return 'an object';
	}
	const text = typeof value === 'string' ? JSON.stringify(value) : String(value);
	return text.length > longestShownText ? `${text.slice(0, longestShownText)}…` : text;
};

const placeOf = (where, fieldName) => (where ? `${where}.${fieldName}` : fieldName);

// --------------------------------------------------
// A FIELD LIST, MADE READY
// A block has a million lines and one field list, so this is done once for each list.

const preparedByFieldList = new WeakMap();

const prepareEntry = (entry) => {
	const patternExpression = entry.pattern && new RegExp(entry.pattern);
	return {
		...entry,
		isRightType: fieldTypes[entry.valueType],
		memberType: memberTypes[entry.valueType],
		patternExpression,
		memberExpression: entry.memberPattern && new RegExp(entry.memberPattern),
		emptyTextIsAllowed:
			entry.valueType === 'any' ||
			(entry.allowedValueList
				? entry.allowedValueList.includes('')
				: !!patternExpression && patternExpression.test('')),
	};
};

const prepareFieldList = (fieldList) => {
	const entryList = fieldList.map(prepareEntry);
	const groupNameList = [...new Set(entryList.map(({ fieldGroup }) => fieldGroup).filter(Boolean))];
	return {
		entryList,
		fieldNameSet: new Set(entryList.map(({ fieldName }) => fieldName)),
		classificationSet: new Set(entryList.flatMap(({ onClassificationList = [] }) => onClassificationList)),
		groupList: groupNameList.map((groupName) => ({
			groupName,
			fieldNameList: entryList
				.filter(({ fieldGroup }) => fieldGroup === groupName)
				.map(({ fieldName }) => fieldName),
		})),
	};
};

const getPrepared = (fieldList) => {
	if (!preparedByFieldList.has(fieldList)) {
		preparedByFieldList.set(fieldList, prepareFieldList(fieldList));
	}
	return preparedByFieldList.get(fieldList);
};

const describePattern = (pattern) =>
	wordsByPattern[pattern] ? `be ${wordsByPattern[pattern]}` : `fit ${pattern}`;

// --------------------------------------------------
// ONE FIELD
// Each check gives the name of the rule that failed and a sentence, or nothing.

const checkAbsent = ({ entry, value }) => {
	const { fieldName, required, requiredWithFieldName, onClassificationList, requiredThere } = entry;
	if (required) {
		return { ruleName: 'required', message: `${fieldName} is missing` };
	}
	if (requiredWithFieldName && value[requiredWithFieldName] !== undefined) {
		return {
			ruleName: 'requiredWithFieldName',
			message: `${fieldName} is missing, and ${requiredWithFieldName} is there`,
		};
	}
	if (requiredThere && onClassificationList.includes(value.classification)) {
		return {
			ruleName: 'requiredThere',
			message: `${fieldName} is missing from a record that is ${value.classification}`,
		};
	}
	return undefined;
};

const checkPresent = ({ entry, value, classificationSet }) => {
	const { fieldName, valueType, allowedValueList, sameAsFieldName, onClassificationList } = entry;
	const fieldValue = value[fieldName];

	if (
		onClassificationList &&
		classificationSet.has(value.classification) &&
		!onClassificationList.includes(value.classification)
	) {
		return {
			ruleName: 'onClassificationList',
			message: `${fieldName} does not belong in a record that is ${value.classification}`,
		};
	}
	if (!entry.isRightType(fieldValue)) {
		return {
			ruleName: 'valueType',
			message: `${fieldName} must be of type ${valueType}, and is ${showValue(fieldValue)}`,
		};
	}
	if (allowedValueList && !allowedValueList.includes(fieldValue)) {
		return {
			ruleName: 'allowedValueList',
			message: `${fieldName} is ${showValue(fieldValue)}, and must be one of ${allowedValueList.map(showValue).join(', ')}`,
		};
	}
	if (fieldValue === '' && !entry.emptyTextIsAllowed) {
		return { ruleName: 'valueType', message: `${fieldName} is empty` };
	}
	if (entry.patternExpression && fieldValue !== null && !entry.patternExpression.test(fieldValue)) {
		return {
			ruleName: 'pattern',
			message: `${fieldName} is ${showValue(fieldValue)}, and must ${describePattern(entry.pattern)}`,
		};
	}
	if (sameAsFieldName && fieldValue !== value[sameAsFieldName]) {
		return {
			ruleName: 'sameAsFieldName',
			message: `${fieldName} is ${showValue(fieldValue)}, and must equal ${sameAsFieldName}, which is ${showValue(value[sameAsFieldName])}`,
		};
	}
	return undefined;
};

// The wrong members of one list or object are one problem. It names the first and counts them all.
const checkMembers = ({ fieldValue, where, ruleName, isRightMember, mustBe }) => {
	const wrongNameList = Object.keys(fieldValue).filter((name) => !isRightMember(fieldValue[name]));
	if (wrongNameList.length === 0) {
		return [];
	}
	const [firstName] = wrongNameList;
	const firstWhere = Array.isArray(fieldValue) ? `${where}[${firstName}]` : placeOf(where, firstName);
	return [
		{
			ruleName,
			message: `${firstWhere} is ${showValue(fieldValue[firstName])}, and must be ${mustBe}`,
			where: firstWhere,
			count: wrongNameList.length,
		},
	];
};

const checkInside = ({ entry, fieldValue, where }) => {
	const { memberType, memberExpression, memberPattern, fieldList } = entry;
	const wrongTypeList = memberType ? checkMembers({ fieldValue, where, ruleName: 'valueType', ...memberType }) : [];
	if (wrongTypeList.length > 0) {
		return wrongTypeList;
	}
	if (memberExpression) {
		return checkMembers({
			fieldValue,
			where,
			ruleName: 'memberPattern',
			isRightMember: (member) => memberExpression.test(member),
			mustBe: wordsByPattern[memberPattern] || `text that fits ${memberPattern}`,
		});
	}
	if (!fieldList || fieldValue === null) {
		return [];
	}
	return Array.isArray(fieldValue)
		? fieldValue.flatMap((member, index) =>
				checkObject({ fieldList, value: member, where: `${where}[${index}]` }),
			)
		: checkObject({ fieldList, value: fieldValue, where });
};

// --------------------------------------------------
// THE WHOLE OBJECT
// A field whose value is undefined is absent.

const checkGroups = ({ groupList, value, where }) =>
	groupList.flatMap(({ groupName, fieldNameList }) => {
		const missingList = fieldNameList.filter((fieldName) => value[fieldName] === undefined);
		return missingList.length === 0 || missingList.length === fieldNameList.length
			? []
			: [
					{
						ruleName: 'fieldGroup',
						message: `the fields of ${groupName} are all there or none is, and ${missingList.join(', ')} is missing`,
						where,
						count: 1,
					},
				];
	});

const checkObject = ({ fieldList, value, where }) => {
	const { entryList, fieldNameSet, classificationSet, groupList } = getPrepared(fieldList);
	const problemList = [];

	entryList.forEach((entry) => {
		const { fieldName } = entry;
		const fieldWhere = placeOf(where, fieldName);
		const isAbsent = value[fieldName] === undefined;
		const problem = isAbsent
			? checkAbsent({ entry, value })
			: checkPresent({ entry, value, classificationSet });
		if (problem) {
			problemList.push({ ...problem, where: fieldWhere, count: 1 });
			return;
		}
		if (!isAbsent && (entry.memberType || entry.fieldList)) {
			checkInside({ entry, fieldValue: value[fieldName], where: fieldWhere }).forEach((inner) =>
				problemList.push(inner),
			);
		}
	});

	Object.keys(value).forEach((fieldName) => {
		if (!fieldNameSet.has(fieldName) && value[fieldName] !== undefined) {
			problemList.push({
				ruleName: 'noUnknownField',
				message: `${fieldName} is not a known field`,
				where: placeOf(where, fieldName),
				count: 1,
			});
		}
	});

	return groupList.length === 0
		? problemList
		: problemList.concat(checkGroups({ groupList, value, where }));
};

// --------------------------------------------------
// checkFields({ fieldList, value }) -> [{ ruleName, message, where, count }]

const checkFields = ({ fieldList, value }) =>
	fieldTypes.object(value)
		? checkObject({ fieldList, value, where: '' })
		: [
				{
					ruleName: 'valueType',
					message: `an object is needed here, and this is ${showValue(value)}`,
					where: '',
					count: 1,
				},
			];

module.exports = { checkFields };

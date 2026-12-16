'use strict';

const escapePointer = require('../escapePointer');
const addLeaves = require('./addLeaves');

const isEmpty = (content) => content === '' || (Array.isArray(content) && content.length === 0);
const isObject = (content) => content !== null && typeof content === 'object' && !Array.isArray(content);

// Every statement that one schema of the publisher's makes. An object inside it is read as a schema too.
const makeAddSchemaStatements = ({ openapiProfile }) => {
	const { enumMemberTextDeclarationList, statementOmissionDeclaration } = openapiProfile;
	const { emptyValueKeywordList, enumMemberRepeatList } = statementOmissionDeclaration;

	const isListedRepeat = ({ schemaName, shapePointer, member }) =>
		enumMemberRepeatList.some(
			({ enumObjectPointer, memberText }) => enumObjectPointer === `${schemaName}${shapePointer}` && memberText === member
		);

	const findCarriedText = ({ schemaName, shapePointer, member }) =>
		enumMemberTextDeclarationList.find(
			({ enumObjectPointer, statedValue }) =>
				enumObjectPointer === `${schemaName}${shapePointer}` && statedValue === member
		);

	// --------------------------------------------------
	// LISTS THAT ARE SETS

	// A member that is there again has a key of its own. The graph can't say it, so it is lost unless the profile lists it.
	const addRepeat = ({ statements, schemaName, pointer, member, repeatNumber, isListed }) => {
		const statement = isListed ? { omittedKind: 'repeatedEnumMember' } : {};
		statements.addValue({ schemaName, pointer: `${pointer}/*@repeat${repeatNumber}`, value: member }, statement);
	};

	const addSet = ({ statements, schemaName, shapePointer, keywordName, memberList }) => {
		const pointer = `${shapePointer}/${keywordName}`;
		memberList.forEach((member, index) => {
			const repeatNumber = memberList.slice(0, index).filter((earlier) => earlier === member).length + 1;
			const isEnum = keywordName === 'enum';
			const carried = isEnum && findCarriedText({ schemaName, shapePointer, member });

			if (repeatNumber > 1) {
				const isListed = isEnum && isListedRepeat({ schemaName, shapePointer, member });
				addRepeat({ statements, schemaName, pointer, member, repeatNumber, isListed });
				return;
			}
			if (carried) {
				statements.addValue({ schemaName, pointer: `${pointer}/*`, value: carried.carriedText });
			}
			statements.addValue(
				{ schemaName, pointer: `${pointer}/*`, value: member },
				carried ? { omittedKind: 'declaredMemberText' } : {}
			);
		});
	};

	// enumNames[i] belongs to enum[i], whatever the order of the two.
	const addMemberNames = ({ statements, schemaName, shape, shapePointer }) => {
		shape.enumNames.forEach((enumName, index) =>
			statements.addValue({
				schemaName,
				pointer: `${shapePointer}/enumNames@${JSON.stringify((shape.enum || [])[index])}`,
				value: enumName,
			})
		);
	};

	// --------------------------------------------------
	// ONE SCHEMA

	const addParts = ({ statements, schemaName, pointer, shapeByName, isDeclared }) => {
		Object.keys(shapeByName).forEach((partName) => {
			const place = { schemaName, pointer: `${pointer}/${escapePointer(partName)}` };
			if (isDeclared) {
				statements.addDeclared(place);
			}
			addContent({ statements, ...place, content: shapeByName[partName] });
		});
	};

	const addKeyword = ({ statements, schemaName, shape, shapePointer, keywordName }) => {
		const content = shape[keywordName];
		const pointer = `${shapePointer}/${escapePointer(keywordName)}`;

		if (isEmpty(content) && emptyValueKeywordList.includes(keywordName)) {
			statements.addValue({ schemaName, pointer, value: content }, { omittedKind: 'emptyValueStatement' });
			return;
		}
		if (['properties', 'definitions'].includes(keywordName) && isObject(content)) {
			addParts({ statements, schemaName, pointer, shapeByName: content, isDeclared: keywordName === 'properties' });
			return;
		}
		if (['required', 'enum'].includes(keywordName) && Array.isArray(content)) {
			addSet({ statements, schemaName, shapePointer, keywordName, memberList: content });
			return;
		}
		if (keywordName === 'enumNames' && Array.isArray(content)) {
			addMemberNames({ statements, schemaName, shape, shapePointer });
			return;
		}
		addContent({ statements, schemaName, pointer, content });
	};

	const addContent = ({ statements, schemaName, pointer, content }) => {
		if (isObject(content) && Object.keys(content).length > 0) {
			Object.keys(content).forEach((keywordName) =>
				addKeyword({ statements, schemaName, shape: content, shapePointer: pointer, keywordName })
			);
			return;
		}
		if (Array.isArray(content) && content.length > 0) {
			content.forEach((member, index) =>
				addContent({ statements, schemaName, pointer: `${pointer}/${index}`, content: member })
			);
			return;
		}
		addLeaves({ statements, place: { schemaName, pointer }, content });
	};

	return ({ statements, schemaName, schema }) => {
		statements.addDeclared({ schemaName, pointer: '' });
		addContent({ statements, schemaName, pointer: '', content: schema });
	};
};

module.exports = makeAddSchemaStatements;

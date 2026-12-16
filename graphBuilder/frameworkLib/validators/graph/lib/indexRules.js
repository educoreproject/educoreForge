'use strict';

// The uniqueness rules and the search indexes: each is there under its own name, on what it should be on,
// and ready.

const { vectorIndexSlotTable, fulltextIndexDeclaration } = require('../graphContract.json');
const uniquenessRuleList = require('../../../graphAccess/lib/uniquenessRules.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const ruleName = 'indexes';
const cypher = `
	SHOW INDEXES YIELD name, type, state, labelsOrTypes, properties, options, owningConstraint
	WHERE type <> 'LOOKUP' RETURN name, type, state, labelsOrTypes, properties, options, owningConstraint`;

const describeIndex = ({ name, type, label, propertyNameList }) => `${type} ${name} on ${label} (${propertyNameList.join(', ')})`;

const listWanted = ({ graphName, embeddingDims }) => {
	const uniqueList = uniquenessRuleList.map(({ constraintName, label, propertyNameList }) => ({
		...{ name: constraintName, type: 'RANGE', label, propertyNameList },
	}));
	const vectorList = Object.entries(vectorIndexSlotTable).map(([vectorPropertyName, { label, indexNameSuffix }]) => ({
		...{ name: `${graphName}${indexNameSuffix}`, type: 'VECTOR', label, propertyNameList: [vectorPropertyName] },
	}));
	const { label, propertyNameList, indexNameSuffix } = fulltextIndexDeclaration;
	const textIndex = { name: `${graphName}${indexNameSuffix}`, type: 'FULLTEXT', label, propertyNameList };
	return [...uniqueList, ...(embeddingDims ? vectorList : []), textIndex].map(describeIndex);
};

const findSettingProblems = ({ foundRowList, embeddingDims }) =>
	foundRowList.flatMap(({ name, type, state, options, owningConstraint }) => {
		const { indexConfig } = options;
		const isRightByType = {
			RANGE: () => Boolean(owningConstraint),
			VECTOR: () => indexConfig['vector.dimensions'] === embeddingDims && `${indexConfig['vector.similarity_function']}`.toLowerCase() === 'cosine',
			FULLTEXT: () => indexConfig['fulltext.analyzer'] === fulltextIndexDeclaration.analyzer,
		};
		const stateProblemList = state === 'ONLINE' ? [] : [`${name} is ${state}`];
		const isRight = isRightByType[type] && isRightByType[type]();
		return isRight ? stateProblemList : [...stateProblemList, `${name} has the wrong settings`];
	});

// passport gives the name that is in the indexes' names, and the vectors' length
const checkIndexes = ({ graphHandle, passport }, callback) => {
	graphHandle.runQuery({ cypher, readOnly: true }, (err, result) => {
		if (err) {
			callback(`${moduleName}: ${err}`);
			return;
		}
		const { graphName, embeddingDims, vectorIndexNameList } = passport;
		const wantedList = listWanted({ graphName, embeddingDims });
		const foundRowList = result.rowList;
		const foundList = foundRowList.map(({ name, type, labelsOrTypes, properties }) =>
			describeIndex({ name, type, label: labelsOrTypes.join(':'), propertyNameList: properties }),
		);
		const foundVectorNames = foundRowList.filter(({ type }) => type === 'VECTOR').map(({ name }) => name).sort();
		const passportIsRight = JSON.stringify(foundVectorNames) === JSON.stringify(vectorIndexNameList);

		const exampleList = [
			...wantedList.filter((oneText) => !foundList.includes(oneText)).map((oneText) => `missing: ${oneText}`),
			...foundList.filter((oneText) => !wantedList.includes(oneText)).map((oneText) => `not wanted: ${oneText}`),
			...findSettingProblems({ foundRowList, embeddingDims }),
			...(passportIsRight ? [] : ["the passport's vectorIndexNameList names others"]),
		];
		const problem = { ruleName, message: 'uniqueness rules or indexes that are wrong', count: exampleList.length, exampleList };
		callback('', { problemList: exampleList.length > 0 ? [problem] : [] });
	});
};

module.exports = { checkIndexes };

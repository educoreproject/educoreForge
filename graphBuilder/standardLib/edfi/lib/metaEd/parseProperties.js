'use strict';

// Reads the properties of a construct. grammar.json says which clauses each type of property has.

const { propertyFormByKeyword, propertyDetailClauseList, definingDomainEntityClauseList } = require('./grammar.json');
const propertyClauses = require('./clauses/propertyClauses');
const { readList, readFilledList } = require('./clauses/readShapes');
const { runClauses } = require('./clauses/runClauses');
const sharedClauses = require('./clauses/sharedClauses');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction = ({ moduleName } = {}) => {
	const clauseByName = { ...sharedClauses, ...propertyClauses };

	const readProperty = (tokenReader) => {
		const found = tokenReader.takeFromTable(propertyFormByKeyword);
		if (!found) {
			return undefined;
		}
		const { propertyType, nameClause, endingClauseList } = found.entry;
		const clauseList = [nameClause, ...propertyDetailClauseList, ...endingClauseList];
		return {
			propertyType,
			sourceLineNumber: found.token.lineNumber,
			...runClauses({ clauseList, clauseByName, tokenReader }),
		};
	};

	// The two entities that an association joins are written like properties, but without an
	// annotation. They become its first two properties.
	const readDefiningDomainEntity = (tokenReader) => {
		tokenReader.expect('DOMAIN_ENTITY_KEYWORD');
		return {
			propertyType: 'definingDomainEntity',
			...runClauses({ clauseList: definingDomainEntityClauseList, clauseByName, tokenReader }),
		};
	};

	return {
		properties: (tokenReader) => ({
			propertyList: readFilledList({ tokenReader, readOne: readProperty, itemName: 'property' }),
		}),
		optionalProperties: (tokenReader) => ({
			propertyList: readList({ tokenReader, readOne: readProperty }),
		}),
		associationProperties: (tokenReader) => ({
			propertyList: [
				readDefiningDomainEntity(tokenReader),
				readDefiningDomainEntity(tokenReader),
				...readList({ tokenReader, readOne: readProperty }),
			],
		}),
	};
};

module.exports = moduleFunction({ moduleName });

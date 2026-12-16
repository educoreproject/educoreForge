'use strict';

// Clauses that only constructs have, except their properties.

const { domainItemByKeyword, interchangeItemByKeyword } = require('../grammar.json');
const {
	afterOptional,
	afterRequired,
	asText,
	asId,
	asCount,
	asFlag,
	readNamespacedName,
	readFilledList,
} = require('./readShapes');
const { runClauses } = require('./runClauses');
const sharedClauses = require('./sharedClauses');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction = ({ moduleName } = {}) => {
	const baseName = (tokenReader) => {
		const { namespaceName, localName } = readNamespacedName(tokenReader);
		return { baseNamespace: namespaceName, baseName: localName };
	};

	// --------------------------------------------------
	// OPTIONS: the items of an enumeration, and of a descriptor's map type

	const itemClauseByName = {
		shortDescription: asText('shortDescription'),
		metaEdId: sharedClauses.metaEdId,
		documentation: afterOptional('DOCUMENTATION', asText('documentationText')),
	};

	const readOptionItem = (tokenReader) =>
		tokenReader.take('ENUMERATION_ITEM') &&
		runClauses({ clauseList: Object.keys(itemClauseByName), clauseByName: itemClauseByName, tokenReader });

	const optionItems = (tokenReader) => ({
		optionItemList: readFilledList({ tokenReader, readOne: readOptionItem, itemName: 'item' }),
	});

	const mapType = (tokenReader) => {
		const mapTypeRequired = tokenReader.take('WITH_MAP_TYPE') !== undefined;
		if (!mapTypeRequired && !tokenReader.take('WITH_OPTIONAL_MAP_TYPE')) {
			return {};
		}
		return {
			mapTypeRequired,
			...afterRequired('DOCUMENTATION', asText('mapTypeDocumentationText'))(tokenReader),
			...optionItems(tokenReader),
		};
	};

	// --------------------------------------------------
	// MEMBERS: the constructs that a domain or an interchange lists

	const memberClauseByName = {
		name: (tokenReader) => {
			const { namespaceName, localName } = readNamespacedName(tokenReader);
			return { memberNamespace: namespaceName, memberName: localName };
		},
		metaEdId: sharedClauses.metaEdId,
	};

	const membersFrom = (memberByKeyword) => (tokenReader) => {
		const readMember = () => {
			const found = tokenReader.takeFromTable(memberByKeyword);
			return (
				found && {
					...found.entry,
					...runClauses({ clauseList: Object.keys(memberClauseByName), clauseByName: memberClauseByName, tokenReader }),
				}
			);
		};
		return { memberList: readFilledList({ tokenReader, readOne: readMember, itemName: 'member' }) };
	};

	return {
		baseName,
		parentDomainName: afterRequired('SUBDOMAIN_OF', asId('parentDomainName')),
		cascadeUpdate: afterOptional('CASCADE_UPDATE', asFlag('allowPrimaryKeyUpdates')),
		footerDocumentation: afterOptional('FOOTER_DOCUMENTATION', asText('footerDocumentationText')),
		extendedDocumentation: afterOptional('EXTENDED_DOCUMENTATION', asText('extendedDocumentationText')),
		useCaseDocumentation: afterOptional('USE_CASE_DOCUMENTATION', asText('useCaseDocumentationText')),
		subdomainPosition: afterOptional('SUBDOMAIN_POSITION', asCount('subdomainPosition')),
		optionItems,
		mapType,
		domainItems: membersFrom(domainItemByKeyword),
		interchangeItems: membersFrom(interchangeItemByKeyword),
	};
};

module.exports = moduleFunction({ moduleName });

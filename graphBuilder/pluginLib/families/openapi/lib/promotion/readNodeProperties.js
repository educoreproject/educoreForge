'use strict';

const addLeaves = require('./addLeaves');
const escapePointer = require('../escapePointer');
const makeVendorExtension = require('../vendorExtension');

// What the program derives, or says about its own work. The source can't be asked for it.
const derivedPropertyNameList = [
	...['searchText', 'parentId', 'path', 'depth', 'crossRefs', 'owningName', 'referencedSchemaNames'],
	...['siteRootSchemaName', 'sitePointer'],
];

// What placeNodes.js and readGraph.js read: where a node stands, and what an option value is called.
const readElsewhereNameList = ['name', 'enumLocator', 'enumName'];

const positionListByRole = {
	DmeClass: [
		{ position: 'schema', step: '' },
		{ position: 'items', step: '/items' },
	],
	DmeProperty: [
		{ position: 'property', step: '' },
		{ position: 'items', step: '/items' },
	],
	DmeOptionSet: [{ position: 'codeList', step: '' }],
	DmeOptionValue: [],
};

// The properties of a node, each back at the keyword it was made from. The forge's table of keywords is read the other way.
const makeReadNodeProperties = ({ openapiProfile, keywordTableByPosition, stableUriPropertyName }) => {
	const vendorExtension = makeVendorExtension(openapiProfile);

	const keywordByPropertyNameByPosition = Object.fromEntries(
		Object.entries(keywordTableByPosition).map(([position, keywordTable]) => [
			position,
			Object.fromEntries(
				Object.entries(keywordTable)
					.filter(([, { propertyName }]) => propertyName)
					.map(([keywordName, { propertyName, carriage }]) => [
						propertyName,
						{ keywordName, isJson: carriage === 'jsonText' },
					])
			),
		])
	);

	const findKeyword = ({ position, propertyName }) => {
		const inTable = (keywordByPropertyNameByPosition[position] || {})[propertyName];
		const vendorName = vendorExtension.keywordNameFor({ propertyName });
		return (
			inTable ||
			(vendorName && { keywordName: vendorName, isJson: vendorExtension.isListValued({ keywordName: vendorName }) })
		);
	};

	// --------------------------------------------------
	// THE PROPERTIES THAT GATHER SEVERAL STATEMENTS

	const addAtKeyword = ({ statements, place, step, keyword, propertyValue }) => {
		const { schemaName, pointer } = place;
		addLeaves({
			statements,
			place: { schemaName, pointer: `${pointer}${step}/${escapePointer(keyword.keywordName)}` },
			content: keyword.isJson ? JSON.parse(propertyValue) : propertyValue,
		});
	};

	const readBranches = ({ statements, node, place, propertyValue }) => {
		JSON.parse(propertyValue).forEach(({ locator, construct, ...carriedProperties }) =>
			Object.entries(carriedProperties).forEach(([propertyName, branchValue]) => {
				const keyword = findKeyword({ position: 'branch', propertyName });
				if (!keyword) {
					statements.addUnread(node.stableId, `compositionBranches${locator}/${propertyName}`, JSON.stringify(branchValue));
					return;
				}
				addAtKeyword({ statements, place, step: locator, keyword, propertyValue: branchValue });
			})
		);
	};

	const addRequired = ({ statements, place: { schemaName, pointer }, requiredName }) =>
		statements.addValue({ schemaName, pointer: `${pointer}/required/*`, value: requiredName });

	const gatheredReaderByName = {
		compositionBranches: readBranches,
		bundleMembership: ({ statements, place: { schemaName }, propertyValue }) =>
			JSON.parse(propertyValue).forEach((sourceFileName) => statements.addFile({ sourceFileName, schemaName })),
		matchedSiteDescriptions: ({ statements, place, propertyValue }) =>
			JSON.parse(propertyValue).forEach(({ locator, description }) =>
				addAtKeyword({
					statements,
					place,
					step: locator,
					keyword: { keywordName: 'description' },
					propertyValue: description,
				})
			),
		requiredNamesFromComposition: ({ statements, place, propertyValue }) =>
			JSON.parse(propertyValue).forEach((requiredName) => addRequired({ statements, place, requiredName })),
		isRequired: ({ statements, node, ownerPlace, propertyValue }) => {
			if (propertyValue) {
				addRequired({ statements, place: ownerPlace, requiredName: node.propertyByName.name });
			}
		},
	};

	// --------------------------------------------------
	// ONE NODE

	const ignoredNameSet = new Set([...derivedPropertyNameList, ...readElsewhereNameList, stableUriPropertyName]);

	return ({ statements, node, place, ownerPlace }) => {
		Object.entries(node.propertyByName)
			.filter(([propertyName]) => !ignoredNameSet.has(propertyName))
			.forEach(([propertyName, propertyValue]) => {
				const readGathered = gatheredReaderByName[propertyName];
				if (readGathered) {
					readGathered({ statements, node, place, ownerPlace, propertyValue });
					return;
				}
				const positionRow = positionListByRole[node.role].find(({ position }) => findKeyword({ position, propertyName }));
				if (!positionRow) {
					statements.addUnread(node.stableId, propertyName, JSON.stringify(propertyValue));
					return;
				}
				const { position, step } = positionRow;
				addAtKeyword({ statements, place, step, keyword: findKeyword({ position, propertyName }), propertyValue });
			});
	};
};

module.exports = makeReadNodeProperties;

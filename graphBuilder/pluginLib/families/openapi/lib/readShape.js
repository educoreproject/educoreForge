'use strict';

const { keywordTableByPosition } = require('./referencedKeywords.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const localReferencePattern = /^#\/components\/schemas\/([^/]+)$/;

const isObject = (candidate) => candidate !== null && typeof candidate === 'object' && !Array.isArray(candidate);

// Everything one shape says: what its node carries, the schemas it refers to, its enums, its oneOf/anyOf/allOf branches.
const joinFindings = (findingsList) => ({
	carriedProperties: Object.assign({}, ...findingsList.map((findings) => findings.carriedProperties)),
	referenceList: findingsList.flatMap((findings) => findings.referenceList || []),
	enumList: findingsList.flatMap((findings) => findings.enumList || []),
	branchList: findingsList.flatMap((findings) => findings.branchList || []),
	faultList: findingsList.flatMap((findings) => findings.faultList || []),
});

const moduleFunction =
	({ moduleName } = {}) =>
	({ vendorExtension, enumMemberTextDeclarationList }) => {
		// --------------------------------------------------
		// ONE KEYWORD, BY ITS CARRIAGE

		const readNodeProperty = ({ keywordValue, keywordRow, place }) => {
			const isRight =
				typeof keywordValue === keywordRow.valueKind &&
				(keywordRow.onlyValue === undefined || keywordRow.onlyValue === keywordValue);
			return isRight
				? { carriedProperties: { [keywordRow.propertyName]: keywordValue } }
				: { faultList: [`${place}: ${JSON.stringify(keywordValue)} is not what this keyword may hold`] };
		};

		const readReference = ({ keywordValue, place, locator, referenceConstruct }) => {
			const match = localReferencePattern.exec(keywordValue);
			return match
				? { referenceList: [{ locator, referenceConstruct, targetSchemaName: match[1] }] }
				: { faultList: [`${place}: ${JSON.stringify(keywordValue)} is not a schema of this document`] };
		};

		// YAML reads an unquoted 1.1 as a number. The profile says which text the publisher meant.
		const textForMember = ({ member, enumObjectPointer }) => {
			const declaration = enumMemberTextDeclarationList.find(
				(candidate) => candidate.enumObjectPointer === enumObjectPointer && candidate.statedValue === member
			);
			return declaration ? declaration.carriedText : member;
		};

		const readEnum = ({ keywordValue, place, locator, ownerPointer }) => {
			const enumObjectPointer = `${ownerPointer}${locator.slice(0, -'/enum'.length)}`;
			const memberTextList = [].concat(keywordValue).map((member) => textForMember({ member, enumObjectPointer }));
			const wrongMember = memberTextList.find((memberText) => typeof memberText !== 'string' || memberText === '');
			return wrongMember === undefined
				? { enumList: [{ enumLocator: locator, memberTextList }] }
				: { faultList: [`${place}: the member ${JSON.stringify(wrongMember)} is not text, and the profile declares none`] };
		};

		const readItems = ({ keywordValue, locator, ownerPointer }) =>
			readShape({ shape: keywordValue, position: 'items', locator, ownerPointer, referenceConstruct: 'items' });

		const readBranch = ({ shape, keywordName, locator, ownerPointer }) => {
			const { carriedProperties, ...findings } = readShape({
				shape,
				position: 'branch',
				locator,
				ownerPointer,
				referenceConstruct: keywordName,
			});
			const isSilent = Object.keys(carriedProperties).length === 0;
			return { ...findings, branchList: isSilent ? [] : [{ locator, construct: keywordName, ...carriedProperties }] };
		};

		const readComposition = ({ keywordName, keywordValue, locator, ownerPointer }) =>
			joinFindings(
				keywordValue.map((shape, branchIndex) =>
					readBranch({ shape, keywordName, locator: `${locator}/${branchIndex}`, ownerPointer })
				)
			);

		const readerByCarriage = {
			nodeProperty: readNodeProperty,
			reference: readReference,
			enum: readEnum,
			items: readItems,
			composition: readComposition,
			readElsewhere: () => ({}),
		};

		// --------------------------------------------------
		// ONE SHAPE

		const readKeyword = ({ keywordName, keywordValue, position, place, ...context }) => {
			if (vendorExtension.isVendorExtension({ keywordName })) {
				const extension = vendorExtension.readVendorExtension({ keywordName, keywordValue, position });
				return extension.fault
					? { faultList: [`${place}: ${extension.fault}`] }
					: { carriedProperties: { [extension.propertyName]: extension.propertyValue } };
			}
			const keywordRow = keywordTableByPosition[position][keywordName];
			return keywordRow
				? readerByCarriage[keywordRow.carriage]({ keywordName, keywordValue, keywordRow, place, ...context })
				: { faultList: [`${place}: the keyword ${keywordName} has no rule at the position '${position}'`] };
		};

		const readShape = ({ shape, position, locator, ownerPointer, referenceConstruct }) => {
			if (!isObject(shape) || (position === 'branch' && Object.keys(shape).length === 0)) {
				return joinFindings([{ faultList: [`${ownerPointer}${locator}: not a schema that says something`] }]);
			}
			return joinFindings(
				Object.keys(shape).map((keywordName) =>
					readKeyword({
						keywordName,
						keywordValue: shape[keywordName],
						position,
						place: `${ownerPointer}${locator}/${keywordName}`,
						locator: `${locator}/${keywordName}`,
						ownerPointer,
						referenceConstruct,
					})
				)
			);
		};

		return { readShape };
	};

module.exports = moduleFunction({ moduleName });

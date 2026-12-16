'use strict';

const { vendorExtensionRule } = require('./referencedKeywords.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const namePattern = new RegExp(vendorExtensionRule.namePatternSource);

// A word that starts with a digit has no capital to show where it begins, so it is marked with '_':
// x-class-pid is xClassPid, and x-1edtech-privacy is x_1edtechPrivacy. The source's name can be read back.
const capitalizeWord = (word) => (/^[0-9]/.test(word) ? `_${word}` : `${word.charAt(0).toUpperCase()}${word.slice(1)}`);

// A word is a capital and what follows it, or '_' and a word that starts with a digit.
const propertyNamePattern = /^x([A-Z][a-z0-9]*|_[0-9][a-z0-9]*)+$/;
const propertyWordPattern = /[A-Z][a-z0-9]*|_[0-9][a-z0-9]*/g;

const isTextList = (candidate) =>
	Array.isArray(candidate) && candidate.length > 0 && candidate.every((member) => typeof member === 'string' && member !== '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ listValuedVendorExtensionNameList }) => {
		const isVendorExtension = ({ keywordName }) => keywordName.startsWith('x-');

		const propertyNameFor = ({ keywordName }) =>
			`x${keywordName.slice('x-'.length).split('-').map(capitalizeWord).join('')}`;

		// The other way: the keyword a node's property was made from, or undefined.
		const keywordNameFor = ({ propertyName }) =>
			propertyNamePattern.test(propertyName)
				? `x-${propertyName.match(propertyWordPattern).map((word) => word.replace('_', '').toLowerCase()).join('-')}`
				: undefined;

		const isListValued = ({ keywordName }) => listValuedVendorExtensionNameList.includes(keywordName);

		// A list is carried as JSON text, so that a list of one doesn't come back as a single value.
		const readVendorExtension = ({ keywordName, keywordValue, position }) => {
			const isListed = isListValued({ keywordName });
			const isRightKind = isListed ? isTextList(keywordValue) : typeof keywordValue === 'string';

			if (!namePattern.test(keywordName) || !vendorExtensionRule.positionList.includes(position) || !isRightKind) {
				return { fault: `the vendor extension ${keywordName} (${JSON.stringify(keywordValue)}) has no rule here` };
			}
			return {
				propertyName: propertyNameFor({ keywordName }),
				propertyValue: isListed ? JSON.stringify(keywordValue) : keywordValue,
			};
		};

		return { isVendorExtension, isListValued, readVendorExtension, keywordNameFor };
	};

module.exports = moduleFunction({ moduleName });

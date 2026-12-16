'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// An enum member may be any text. What an ID may not hold is percent-encoded; the node's name keeps the member as it is.
const encodeCharacter = (character) =>
	/[A-Za-z0-9@_$.:-]/.test(character)
		? character
		: encodeURIComponent(character).replace(/[!'()*]/g, (mark) => `%${mark.charCodeAt(0).toString(16).toUpperCase()}`);

const encodeMember = (memberText) => Array.from(memberText).map(encodeCharacter).join('');

const moduleFunction =
	({ moduleName } = {}) =>
	({ stableIdPrefix }) => {
		const forSchema = ({ schemaName }) => `${stableIdPrefix}${schemaName}`;
		const forProperty = ({ schemaName, propertyName }) => `${forSchema({ schemaName })}/${propertyName}`;
		const forEnum = ({ schemaName, propertyName }) => `${forProperty({ schemaName, propertyName })}/enum`;
		const forEnumMember = ({ schemaName, propertyName, memberText }) =>
			`${forEnum({ schemaName, propertyName })}/${encodeMember(memberText)}`;

		return { forSchema, forProperty, forEnum, forEnumMember };
	};

module.exports = moduleFunction({ moduleName });

'use strict';

// Clauses that only properties have.

const { annotationKindByKeyword } = require('../grammar.json');
const { afterOptional, afterRequired, asText, asId, asFlag, readNamespacedName, readList } = require('./readShapes');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction = ({ moduleName } = {}) => {
	// --------------------------------------------------
	// NAMES

	const namespacedPropertyName = (tokenReader) => {
		const { namespaceName, localName } = readNamespacedName(tokenReader);
		return { propertyNamespace: namespaceName, propertyName: localName };
	};

	const extendedCommonName = (tokenReader) => ({ commonExtensionOverride: true, ...namespacedPropertyName(tokenReader) });

	const sharedTypeName = (tokenReader) => {
		const { namespaceName, localName } = readNamespacedName(tokenReader);
		return {
			sharedTypeNamespace: namespaceName,
			sharedTypeName: localName,
			...afterOptional('SHARED_NAMED', asId('sharedPropertyName'))(tokenReader),
		};
	};

	const roleName = afterOptional('ROLE_NAME', (tokenReader) => ({
		...asId('roleNameName')(tokenReader),
		...afterOptional('SHORTEN_TO', asId('shortenToName'))(tokenReader),
	}));

	// --------------------------------------------------
	// WHAT IS SAID OF IT

	const documentationOrInherited = (tokenReader) =>
		tokenReader.take('INHERITED') ? { documentationInherited: true } : asText('documentationText')(tokenReader);

	const annotation = (tokenReader) => {
		const found = tokenReader.takeFromTable(annotationKindByKeyword);
		if (!found) {
			tokenReader.noteFault('expected what the property is, such as is required');
			return {};
		}
		return {
			annotationKind: found.entry,
			...(found.token.tokenType === 'IDENTITY_RENAME' ? asId('renamesIdentityPropertyName')(tokenReader) : {}),
		};
	};

	// --------------------------------------------------
	// MERGES: merge Session.School with CourseOffering.School

	const readPath = (tokenReader) => {
		const nameList = [tokenReader.expect('ID').text];
		while (tokenReader.take('PERIOD')) {
			nameList.push(tokenReader.expect('ID').text);
		}
		return nameList.join('.');
	};

	const readMergeDirective = (tokenReader) => {
		if (!tokenReader.take('MERGE_REFERENCE')) {
			return undefined;
		}
		const sourcePropertyPath = readPath(tokenReader);
		tokenReader.expect('WITH');
		return { sourcePropertyPath, targetPropertyPath: readPath(tokenReader) };
	};

	const mergeDirectives = (tokenReader) => {
		const mergeDirectiveList = readList({ tokenReader, readOne: readMergeDirective });
		return mergeDirectiveList.length > 0 ? { mergeDirectiveList } : {};
	};

	return {
		propertyName: asId('propertyName'),
		namespacedPropertyName,
		extendedCommonName,
		sharedTypeName,
		roleName,
		propertyDocumentation: afterRequired('DOCUMENTATION', documentationOrInherited),
		annotation,
		queryableField: afterOptional('IS_QUERYABLE_FIELD', asFlag('isQueryableField')),
		potentiallyLogical: afterOptional('POTENTIALLY_LOGICAL', asFlag('potentiallyLogical')),
		weakReference: afterOptional('IS_WEAK_REFERENCE', asFlag('isWeakReference')),
		mergeDirectives,
	};
};

module.exports = moduleFunction({ moduleName });

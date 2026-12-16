'use strict';

// Opens one node of the model: openNode({ node, nodeByStableId }) gives
//
//     place              the place of its statements
//     predicateByName    what each of its properties says
//     statementList      what takes more than one property to say
//     readNameList       the names of those properties

const graphProperties = require('./graphProperties.json');
const { placeOfConstruct, placeOfProperty, placeOfOption, sayOne, sayMerge } = require('./statementForms');

const { predicateByConstructProperty, predicateByPropertyProperty, predicateByOptionPropertyByOrigin } = graphProperties;

const qualify = ({ namespaceName, localName }) => (namespaceName ? `${namespaceName}.${localName}` : localName);

const openConstruct = ({ node: { propertyByName } }) => {
	const { name, constructType, baseName, baseNamespace, extendeeName, extendeeNamespace } = propertyByName;
	const place = placeOfConstruct({ constructType, constructName: name });
	const based = qualify({ namespaceName: baseNamespace, localName: baseName });
	const extended = qualify({ namespaceName: extendeeNamespace, localName: extendeeName });
	return {
		place,
		predicateByName: predicateByConstructProperty,
		readNameList: ['name', 'constructType', 'baseName', 'baseNamespace', 'extendeeName', 'extendeeNamespace'],
		statementList: [
			sayOne({ place, predicate: 'declaredAs', object: constructType }),
			baseName && sayOne({ place, predicate: 'basedOn', object: based }),
			extendeeName && sayOne({ place, predicate: 'extends', object: extended }),
			extendeeNamespace && sayOne({ place, predicate: 'constructNamespace', object: extendeeNamespace }),
		].filter(Boolean),
	};
};

// The graph's name of a property has its role before it, unless the two are the same.
const takeRoleOff = ({ name, roleNameName = '' }) =>
	name !== roleNameName && name.startsWith(roleNameName) ? name.slice(roleNameName.length) : name;

const openProperty = ({ node: { propertyByName } }) => {
	const { owningConstructType, owningConstructName, roleNameName, mergeDirectives } = propertyByName;
	const { sharedTypeName, sharedTypeNamespace, sharedPropertyName } = propertyByName;
	const ownerPlace = placeOfConstruct({ constructType: owningConstructType, constructName: owningConstructName });
	const localName = takeRoleOff(propertyByName);
	const place = placeOfProperty({ ownerPlace, localName, roleName: roleNameName });
	const sharedType = qualify({ namespaceName: sharedTypeNamespace, localName: sharedTypeName });
	const mergeList = mergeDirectives ? JSON.parse(mergeDirectives) : [];
	return {
		place,
		predicateByName: predicateByPropertyProperty,
		readNameList: [
			...['name', 'owningConstructType', 'owningConstructName', 'mergeDirectives'],
			...['sharedTypeName', 'sharedTypeNamespace'],
			// It repeats the name. If it doesn't, it is left for the unread.
			...(sharedPropertyName === localName ? ['sharedPropertyName'] : []),
		],
		statementList: [
			sharedTypeName && sayOne({ place, predicate: 'sharedType', object: sharedType }),
			...mergeList.map(({ sourcePropertyPath, targetPropertyPath }) =>
				sayMerge({ place, sourcePath: sourcePropertyPath, targetPath: targetPropertyPath }),
			),
		].filter(Boolean),
	};
};

const openOption = ({ node: { propertyByName }, nodeByStableId }) => {
	const { name, parentId, valueOrigin } = propertyByName;
	const isItem = valueOrigin !== 'descriptorCodeValueXml';
	const { constructType, name: constructName } = nodeByStableId.get(parentId).propertyByName;
	const place = placeOfOption({ ownerPlace: placeOfConstruct({ constructType, constructName }), optionText: name });
	return {
		place,
		predicateByName: predicateByOptionPropertyByOrigin[valueOrigin],
		readNameList: ['name', 'valueOrigin'],
		statementList: isItem ? [sayOne({ place, predicate: 'itemOf', object: constructName })] : [],
	};
};

const openerByRole = { DmeProperty: openProperty, DmeOptionValue: openOption };

const openNode = ({ node, nodeByStableId }) => (openerByRole[node.role] || openConstruct)({ node, nodeByStableId });

module.exports = { openNode };

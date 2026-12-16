'use strict';

// What an xpath says of a field: describePlace({ xpath }).
//
//     /StudentPersonals/StudentPersonal/Name/@Type
//
// The first two parts are the collection and the object. The rest is the field's place in the object.

const objectPartCount = 2;
const sharedBlockNameList = ['SIF_Metadata', 'SIF_ExtendedElements'];

const splitXpath = (xpath) => xpath.split('/').slice(1);
const joinXpath = (partList) => `/${partList.join('/')}`;

// The xpath one step up.
const parentOfXpath = (xpath) => xpath.slice(0, xpath.lastIndexOf('/'));

const describePlace = ({ xpath }) => {
	const partList = splitXpath(xpath);
	const relativePartList = partList.slice(objectPartCount);
	const isAttribute = partList.at(-1).startsWith('@');

	// An attribute belongs to its element, so its parent is the element's. It is never above the object.
	const parentPartCount = Math.max(partList.length - (isAttribute ? 2 : 1), objectPartCount);

	return {
		objectPath: joinXpath(partList.slice(0, objectPartCount)),
		objectName: partList[objectPartCount - 1],
		relativePath: relativePartList.join('/'),
		parentPath: joinXpath(partList.slice(0, parentPartCount)),
		xpathDepth: partList.length,
		isAttribute,
		sharedBlock: sharedBlockNameList.find((blockName) => relativePartList.includes(blockName)) || 'model',
	};
};

module.exports = { describePlace, parentOfXpath };

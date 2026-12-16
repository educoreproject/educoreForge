'use strict';

// What pluginLib hands a bridge plugin, for the bench tests that try a plugin without the framework.

const helperNameList = [
	'makeListedBridge',
	'readNodes',
	'readLinks',
	'splitNameIntoIdeas',
	'findByProperty',
];

module.exports = Object.fromEntries(
	helperNameList.map((helperName) => [helperName, require(`../../../pluginLib/bridge/${helperName}`)]),
);

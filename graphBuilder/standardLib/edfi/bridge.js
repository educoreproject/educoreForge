'use strict';

// Ed-Fi's links to CEDS and to CTDL. The judge is also shown the ideas in each property's names.

const bridgeFacts = require('./bridgeFacts.json');

const moduleFunction =
	() =>
	({ pluginLib }) => {
		const listIdeas = ({ node }) => {
			const { name, owningConstructName, path } = node.propertyByName;
			const nameList = [name, owningConstructName, path].filter(Boolean);
			return pluginLib.splitNameIntoIdeas({ nameList }).ideaList.join(', ');
		};

		return pluginLib.makeListedBridge({
			bridgeFacts,
			subjectIdListByFileName: {},
			computeFieldByName: { componentIdeaList: listIdeas },
			changes: {},
		});
	};

module.exports = moduleFunction();

'use strict';

// spikeArguments.js — the spike's one argument. The query script is wired to one graph, so the graph named on the command
// line must be that graph: any other name (or none) is refused by name before anything is asked of a server.
const graphRefusalOf = ({ graphName, configuredGraphName }) => {
	if (typeof configuredGraphName !== 'string' || configuredGraphName.length === 0) {
		return 'spikeConfig.json names no graphName';
	}
	if (graphName === undefined || graphName === true || graphName === '') {
		return '--graph=<graphName> is required';
	}
	if (graphName !== configuredGraphName) {
		return `--graph=${graphName} is not the graph the query script is wired to (${configuredGraphName})`;
	}
	return '';
};

// configRefusalOf — every field of spikeConfig.json is required and checked; nothing in it is defaulted in code (self-audit
// shortfall found 2026-12-12: the run read these fields unchecked, so an absent path failed late and obscurely)
const REQUIRED_FILE_FIELD_LIST = ['ontologyFilePath', 'shapesFilePath', 'pythonExecutablePath'];
const configRefusalOf = ({ spikeConfig, fileExists }) => {
	const problemList = [];
	['graphName', 'demoQueryScriptPath', 'spikeDataDirectoryPath'].concat(REQUIRED_FILE_FIELD_LIST).forEach((fieldName) => {
		if (typeof spikeConfig[fieldName] !== 'string' || spikeConfig[fieldName].length === 0) {
			problemList.push(`${fieldName} is absent`);
		}
	});
	REQUIRED_FILE_FIELD_LIST.filter((fieldName) => typeof spikeConfig[fieldName] === 'string' && !fileExists(spikeConfig[fieldName])).forEach((fieldName) => problemList.push(`${fieldName} names no file: ${spikeConfig[fieldName]}`));
	if (!Number.isInteger(spikeConfig.pageRowLimit) || spikeConfig.pageRowLimit < 1 || spikeConfig.pageRowLimit > 5000) {
		problemList.push(`pageRowLimit must be an integer from 1 to 5000 (the brief's ceiling), not ${JSON.stringify(spikeConfig.pageRowLimit)}`);
	}
	if (!Number.isInteger(spikeConfig.identitySampleSize) || spikeConfig.identitySampleSize < 1) {
		problemList.push(`identitySampleSize must be a positive integer, not ${JSON.stringify(spikeConfig.identitySampleSize)}`);
	}
	return problemList.length > 0 ? `spikeConfig.json: ${problemList.join('; ')}` : '';
};

module.exports = { graphRefusalOf, configRefusalOf };

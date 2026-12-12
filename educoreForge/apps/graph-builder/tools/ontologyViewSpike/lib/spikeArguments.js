'use strict';

// spikeArguments.js — the spike's arguments and configuration, refused by name before anything is asked of a server.
//
//   graphRefusalOf({ graphName, configuredGraphName }) → '' | refusal text
//       The query script is wired to one graph, so the graph named on the command line must be that graph.
//   configRefusalOf({ spikeConfig, fileExists, spikeDirectoryPath }) → '' | refusal text
//       Every field of spikeConfig.json is required and checked; nothing in it is defaulted in code (self-audit shortfall
//       found 2026-12-12: the run read these fields unchecked, so an absent path failed late and obscurely).
//   ontologyChoiceOf({ ontologyVersionText, spikeConfig, sha256Of }) → { error } | { ontologyVersionText, ontologyFilePath,
//       shapesFilePath, viewRulesFileName }
//       --ontology=<version> is required (no default); the version must be one spikeConfig.ontologyByVersion names, and both
//       its files must still carry the sha256 recorded there (a changed Turtle is refused, never run quietly).

const SHA256_PATTERN = /^[0-9a-f]{64}$/;
const ONTOLOGY_FILE_FIELD_LIST = ['ontologyFilePath', 'shapesFilePath'];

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

const isFilledText = (candidate) => typeof candidate === 'string' && candidate.length > 0;

const configRefusalOf = ({ spikeConfig, fileExists, spikeDirectoryPath }) => {
	const problemList = [];
	['graphName', 'demoQueryScriptPath', 'spikeDataDirectoryPath', 'pythonExecutablePath'].forEach((fieldName) => {
		if (!isFilledText(spikeConfig[fieldName])) {
			problemList.push(`${fieldName} is absent`);
		}
	});
	if (isFilledText(spikeConfig.pythonExecutablePath) && !fileExists(spikeConfig.pythonExecutablePath)) {
		problemList.push(`pythonExecutablePath names no file: ${spikeConfig.pythonExecutablePath}`);
	}
	const ontologyByVersion = spikeConfig.ontologyByVersion;
	if (!ontologyByVersion || typeof ontologyByVersion !== 'object' || Object.keys(ontologyByVersion).length === 0) {
		problemList.push('ontologyByVersion is absent or names no version');
	} else {
		Object.entries(ontologyByVersion).forEach(([versionText, oneOntology]) => {
			ONTOLOGY_FILE_FIELD_LIST.forEach((fieldName) => {
				if (!isFilledText(oneOntology[fieldName])) {
					problemList.push(`ontology ${versionText}: ${fieldName} is absent`);
				} else if (!fileExists(oneOntology[fieldName])) {
					problemList.push(`ontology ${versionText}: ${fieldName} names no file: ${oneOntology[fieldName]}`);
				}
			});
			['ontologySha256', 'shapesSha256'].filter((fieldName) => !SHA256_PATTERN.test(oneOntology[fieldName] || '')).forEach((fieldName) => problemList.push(`ontology ${versionText}: ${fieldName} is not a sha256`));
			if (!isFilledText(oneOntology.viewRulesFileName) || !fileExists(`${spikeDirectoryPath}/${oneOntology.viewRulesFileName}`)) {
				problemList.push(`ontology ${versionText}: viewRulesFileName names no file in the spike directory: ${JSON.stringify(oneOntology.viewRulesFileName)}`);
			}
		});
	}
	if (!Number.isInteger(spikeConfig.pageRowLimit) || spikeConfig.pageRowLimit < 1 || spikeConfig.pageRowLimit > 5000) {
		problemList.push(`pageRowLimit must be an integer from 1 to 5000 (the brief's ceiling), not ${JSON.stringify(spikeConfig.pageRowLimit)}`);
	}
	if (!Number.isInteger(spikeConfig.identitySampleSize) || spikeConfig.identitySampleSize < 1) {
		problemList.push(`identitySampleSize must be a positive integer, not ${JSON.stringify(spikeConfig.identitySampleSize)}`);
	}
	return problemList.length > 0 ? `spikeConfig.json: ${problemList.join('; ')}` : '';
};

const ontologyChoiceOf = ({ ontologyVersionText, spikeConfig, sha256Of }) => {
	if (!isFilledText(ontologyVersionText)) {
		return { error: `--ontology=<version> is required (one of ${Object.keys(spikeConfig.ontologyByVersion).join(', ')}); there is no default` };
	}
	const oneOntology = spikeConfig.ontologyByVersion[ontologyVersionText];
	if (oneOntology === undefined) {
		return { error: `--ontology=${ontologyVersionText} is no version spikeConfig.json names (${Object.keys(spikeConfig.ontologyByVersion).join(', ')})` };
	}
	const mismatchList = [['ontologyFilePath', 'ontologySha256'], ['shapesFilePath', 'shapesSha256']]
		.filter(([pathFieldName, shaFieldName]) => sha256Of(oneOntology[pathFieldName]) !== oneOntology[shaFieldName])
		.map(([pathFieldName, shaFieldName]) => `${oneOntology[pathFieldName]} no longer has sha256 ${oneOntology[shaFieldName]}`);
	if (mismatchList.length > 0) {
		return { error: `ontology ${ontologyVersionText}: ${mismatchList.join('; ')}` };
	}
	return { ontologyVersionText, ontologyFilePath: oneOntology.ontologyFilePath, shapesFilePath: oneOntology.shapesFilePath, viewRulesFileName: oneOntology.viewRulesFileName };
};

module.exports = { graphRefusalOf, configRefusalOf, ontologyChoiceOf };

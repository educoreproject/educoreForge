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

module.exports = { graphRefusalOf };

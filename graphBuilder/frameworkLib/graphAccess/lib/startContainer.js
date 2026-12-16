'use strict';

// Makes and starts the container of a new graph. Gives its ports and password; it isn't ready yet.

const crypto = require('crypto');
const { runDocker } = require('./runDocker');
const { choosePorts } = require('./choosePorts');
const containerSettings = require('../containerSettings.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const nameInUse = 'nameInUse';

// --------------------------------------------------
// WHAT DOCKER SAYS

const saysNameInUse = (dockerError) => /is already in use by container/.test(dockerError);
const saysPortTaken = (dockerError) => /port is already allocated|address already in use|ports are not available/i.test(dockerError);

// --------------------------------------------------
// THE COMMAND

const makeRunArguments = ({ graphName, manifestId, createdAt, boltPort, browserPort, neo4jImage }) => {
	const { hostAddress, boltPortInContainer, browserPortInContainer, environmentByName } = containerSettings;

	const labelList = [
		`${containerSettings.programLabel}=${containerSettings.programLabelValue}`,
		`${containerSettings.manifestIdLabel}=${manifestId}`,
		`${containerSettings.createdAtLabel}=${createdAt}`,
	];
	const mountList = containerSettings.volumePathList.map(
		(onePath) => `type=volume,destination=${onePath},volume-label=${containerSettings.volumeGraphNameLabel}=${graphName}`,
	);

	return [
		'run',
		'--detach',
		...['--name', graphName],
		...['--publish', `${hostAddress}:${boltPort}:${boltPortInContainer}`],
		...['--publish', `${hostAddress}:${browserPort}:${browserPortInContainer}`],
		...labelList.flatMap((oneLabel) => ['--label', oneLabel]),
		...mountList.flatMap((oneMount) => ['--mount', oneMount]),
		...Object.keys(environmentByName).flatMap((oneName) => ['--env', `${oneName}=${environmentByName[oneName]}`]),
		// a name alone: docker takes the value from its own environment
		...['--env', 'NEO4J_AUTH'],
		neo4jImage,
	];
};

// --------------------------------------------------
// START, WITH THE NEXT PORTS IF THESE ARE TAKEN

const startContainer = ({ graphName, manifestId, createdAt, graphSettings }, callback) => {
	const { neo4jImage, portSearchStart, portSearchSpan } = graphSettings;
	// hexadecimal: a password that starts with `-` stops Neo4j
	const password = crypto.randomBytes(18).toString('hex');
	const environment = { NEO4J_AUTH: `${containerSettings.userName}/${password}` };

	const tryFrom = (firstPort) => {
		choosePorts({ firstPort, lastPort: portSearchStart + portSearchSpan - 1 }, (portErr, pair) => {
			if (portErr) {
				callback(`${moduleName}: ${portErr}`);
				return;
			}
			const argumentList = makeRunArguments({ graphName, manifestId, createdAt, ...pair, neo4jImage });

			runDocker({ argumentList, environment }, (err) => {
				if (!err) {
					callback('', { ...pair, password });
					return;
				}
				if (saysNameInUse(err)) {
					callback(nameInUse);
					return;
				}
				// docker made the container before it found that it couldn't start it
				runDocker({ argumentList: ['rm', '--force', '--volumes', graphName] }, () => {
					if (saysPortTaken(err)) {
						tryFrom(pair.boltPort + 2);
						return;
					}
					callback(`${moduleName}: ${err}`);
				});
			});
		});
	};
	tryFrom(portSearchStart);
};

module.exports = { startContainer, nameInUse };

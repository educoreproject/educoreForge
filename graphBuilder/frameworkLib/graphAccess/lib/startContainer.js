'use strict';

// Makes and starts the container of a new graph. Gives its ID, ports and password; it isn't ready yet.
//
// Docker is told to make the container, and then to start it. When making fails, nothing was made and there
// is nothing to remove. When starting fails, what is removed is the ID that was just made. A name is never
// enough: it may belong to somebody else's container.

const crypto = require('crypto');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { removeContainer } = require('./removeContainer');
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

const makeCreateArguments = ({ graphName, manifestId, createdAt, creationId, boltPort, browserPort, neo4jImage }) => {
	const { hostAddress, boltPortInContainer, browserPortInContainer, environmentByName } = containerSettings;

	const labelList = [
		`${containerSettings.programLabel}=${containerSettings.programLabelValue}`,
		`${containerSettings.manifestIdLabel}=${manifestId}`,
		`${containerSettings.createdAtLabel}=${createdAt}`,
		`${containerSettings.creationIdLabel}=${creationId}`,
	];
	const mountList = containerSettings.volumePathList.map(
		(onePath) => `type=volume,destination=${onePath},volume-label=${containerSettings.volumeGraphNameLabel}=${graphName}`,
	);

	return [
		'create',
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
// MAKE AND START, WITH THE NEXT PORTS IF THESE ARE TAKEN

const startContainer = ({ graphName, manifestId, createdAt, creationId, graphSettings }, callback) => {
	const { neo4jImage, portSearchStart, portSearchSpan } = graphSettings;
	// hexadecimal: a password that starts with `-` stops Neo4j
	const password = crypto.randomBytes(18).toString('hex');
	const environment = { NEO4J_AUTH: `${containerSettings.userName}/${password}` };

	const tryFrom = (firstPort) => {
		const taskList = new taskListPlus();

		taskList.push((args, next) => {
			choosePorts({ firstPort, lastPort: portSearchStart + portSearchSpan - 1 }, (err, pair) => {
				next(err && `${moduleName}: ${err}`, { ...args, pair });
			});
		});

		taskList.push((args, next) => {
			const argumentList = makeCreateArguments({ graphName, manifestId, createdAt, creationId, ...args.pair, neo4jImage });
			runDocker({ argumentList, environment }, (err, output) => {
				if (err) {
					next(saysNameInUse(err) ? nameInUse : `${moduleName}: ${err}`);
					return;
				}
				next('', { ...args, containerId: output.stdout.trim() });
			});
		});

		taskList.push((args, next) => {
			const { containerId, pair } = args;
			runDocker({ argumentList: ['start', containerId] }, (err) => {
				if (!err) {
					next('', { ...args, isStarted: true });
					return;
				}
				removeContainer({ containerId }, (removeErr) => {
					if (removeErr || !saysPortTaken(err)) {
						next(`${moduleName}: ${err}${removeErr ? `. And it couldn't be removed: ${removeErr}` : ''}`);
						return;
					}
					next('', { ...args, isStarted: false, nextPort: pair.boltPort + 2 });
				});
			});
		});

		pipeRunner(taskList.getList(), {}, (err, args) => {
			if (err) {
				callback(err);
				return;
			}
			if (!args.isStarted) {
				tryFrom(args.nextPort);
				return;
			}
			callback('', { containerId: args.containerId, ...args.pair, password });
		});
	};
	tryFrom(portSearchStart);
};

module.exports = { startContainer, nameInUse };

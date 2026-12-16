'use strict';

// The next two neighbouring ports, for Bolt and browser, that no running container has, and none
// of our graphs, which may be stopped for now. Docker has the last word: if it says a port is taken after all, startContainer asks again from the next pair.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { findGraphs } = require('./findGraphs');
const { runDocker } = require('./runDocker');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// `docker ps` writes a port as 127.0.0.1:7811->7687/tcp, and neighbours as 0.0.0.0:7811-7812->...
const readPublishedPorts = (portText) => {
	const portSet = new Set();
	for (const [, first, last] of portText.matchAll(/:(\d+)(?:-(\d+))?->/g)) {
		for (let port = Number(first); port <= Number(last || first); port++) {
			portSet.add(port);
		}
	}
	return portSet;
};

const findFreePair = ({ publishedPortSet, firstPort, lastPort }) => {
	for (let boltPort = firstPort; boltPort + 1 <= lastPort; boltPort += 2) {
		if (!publishedPortSet.has(boltPort) && !publishedPortSet.has(boltPort + 1)) {
			return { boltPort, browserPort: boltPort + 1 };
		}
	}
	return undefined;
};

const choosePorts = ({ firstPort, lastPort }, callback) => {
	const taskList = new taskListPlus();

	taskList.push((args, next) => {
		runDocker({ argumentList: ['ps', '--format', '{{.Ports}}'] }, (err, output) => {
			next(err, { ...args, publishedPortSet: err ? undefined : readPublishedPorts(output.stdout) });
		});
	});

	taskList.push((args, next) => {
		findGraphs((err, result) => {
			if (err) {
				next(err);
				return;
			}
			result.graphList.forEach(({ boltPort, browserPort }) => args.publishedPortSet.add(boltPort).add(browserPort));
			next('', args);
		});
	});

	pipeRunner(taskList.getList(), {}, (err, args) => {
		if (err) {
			callback(`${moduleName}: ${err}`);
			return;
		}
		const pair = findFreePair({ publishedPortSet: args.publishedPortSet, firstPort, lastPort });
		if (!pair) {
			callback(`${moduleName}: no two free ports from ${firstPort} to ${lastPort}`);
			return;
		}
		callback('', pair);
	});
};

module.exports = { choosePorts, readPublishedPorts, findFreePair };

'use strict';

// The graphs on this machine: the containers that have our label. Every other container is out of reach,
// because all that graphAccess does to a container starts here.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { runDocker } = require('./runDocker');
const containerSettings = require('../containerSettings.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const { programLabel, programLabelValue, manifestIdLabel, createdAtLabel, creationIdLabel } = containerSettings;
const passwordStart = `NEO4J_AUTH=${containerSettings.userName}/`;

// --------------------------------------------------
// ONE CONTAINER

const portOf = (container, portInContainer) =>
	Number(container.HostConfig.PortBindings[`${portInContainer}/tcp`][0].HostPort);

const describeContainer = (container) => ({
	containerId: container.Id,
	graphName: container.Name.replace(/^\//, ''),
	boltPort: portOf(container, containerSettings.boltPortInContainer),
	browserPort: portOf(container, containerSettings.browserPortInContainer),
	isRunning: container.State.Running,
	manifestId: container.Config.Labels[manifestIdLabel],
	createdAt: container.Config.Labels[createdAtLabel],
	creationId: container.Config.Labels[creationIdLabel],
	password: container.Config.Env.find((oneLine) => oneLine.startsWith(passwordStart)).slice(passwordStart.length),
});

// --------------------------------------------------
// ALL OF THEM

const findGraphs = (callback) => {
	const taskList = new taskListPlus();

	taskList.push((args, next) => {
		const localCallback = (err, output) => {
			if (err) {
				next(`${moduleName}: ${err}`);
				return;
			}
			const containerIdList = output.stdout.split('\n').filter(Boolean);
			if (containerIdList.length === 0) {
				next('skipRestOfPipe', { ...args, graphList: [] });
				return;
			}
			next('', { ...args, containerIdList });
		};
		const argumentList = ['ps', '-aq', '--no-trunc', '--filter', `label=${programLabel}=${programLabelValue}`];
		runDocker({ argumentList }, localCallback);
	});

	taskList.push((args, next) => {
		const localCallback = (err, output) => {
			// another run may have removed one since the list was made. The rest are still given
			if (err && !/no such (object|container)/i.test(err)) {
				next(`${moduleName}: ${err}`);
				return;
			}
			next('', { ...args, graphList: JSON.parse(output.stdout).map(describeContainer) });
		};
		runDocker({ argumentList: ['inspect', '--type', 'container', ...args.containerIdList] }, localCallback);
	});

	pipeRunner(taskList.getList(), {}, (err, args) => {
		if (err && err !== 'skipRestOfPipe') {
			callback(err);
			return;
		}
		callback('', { graphList: args.graphList });
	});
};

const findGraph = ({ graphName }, callback) => {
	findGraphs((err, result) => {
		if (err) {
			callback(err);
			return;
		}
		const graph = result.graphList.find((oneGraph) => oneGraph.graphName === graphName);
		if (!graph) {
			const nameList = result.graphList.map((oneGraph) => oneGraph.graphName).sort();
			callback(`${moduleName}: there is no graph ${graphName}. There are: ${nameList.join(', ') || 'none'}`);
			return;
		}
		callback('', { graph });
	});
};

module.exports = { findGraphs, findGraph };

'use strict';

// What graphAccess tells docker to do, with a stand-in for docker that writes the commands down. Above all:
// nothing is ever removed, started or renamed by its name.

const { spawnSync, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { checkEqual, checkTrue, checkIncludes, finish } = require('../../../test/testKit');
const graphSettings = require('./graphSettings.json');

const fakeFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'fakeDocker-'));
process.env.FAKE_DOCKER_FOLDER = fakeFolder;
process.env.PATH = `${path.join(__dirname, 'fakeDocker')}:${process.env.PATH}`;

const makeGraphAccess = require('../graphAccess');
const graphAccess = makeGraphAccess({ settings: { graph: { ...graphSettings, readyTimeoutSeconds: 1 } } });

const madeId = 'a'.repeat(64);
const ourId = 'b'.repeat(64);

// --------------------------------------------------
// THE STAND-IN

const answer = (fileTextByName) => {
	fs.readdirSync(fakeFolder).forEach((fileName) => fs.unlinkSync(path.join(fakeFolder, fileName)));
	Object.keys(fileTextByName).forEach((fileName) => fs.writeFileSync(path.join(fakeFolder, fileName), fileTextByName[fileName]));
};
const readCommands = () => fs.readFileSync(path.join(fakeFolder, 'commands.txt'), 'utf8').trim().split('\n');
const commandsThatStart = (commandName) => readCommands().filter((oneCommand) => oneCommand.startsWith(`${commandName} `));

const checkOnlyIds = (what) => {
	['rm', 'start', 'rename'].forEach((commandName) => {
		commandsThatStart(commandName).forEach((oneCommand) => {
			const [target] = oneCommand.split(' ').slice(1).filter((onePart) => !onePart.startsWith('-'));
			checkTrue(`${what}: "${oneCommand}" is for an ID`, /^[0-9a-f]{64}$/.test(target));
		});
	});
};

const ourContainer = JSON.stringify([
	{
		Id: ourId,
		Name: '/ourGraph',
		State: { Running: false },
		Config: {
			Labels: { 'educoreForge.program': 'graphBuilder', 'educoreForge.creationId': 'c1' },
			Env: ['NEO4J_AUTH=neo4j/none'],
		},
		HostConfig: { PortBindings: { '7687/tcp': [{ HostPort: '7811' }], '7474/tcp': [{ HostPort: '7812' }] } },
	},
]);
const oneGraphOfOurs = { 'ps.out': `${ourId}\n`, 'inspect.out': ourContainer };

// --------------------------------------------------
// THE CASES

const taskList = new taskListPlus();
const request = { graphName: 'somebodyElses', manifestId: 'none' };

taskList.push((args, next) => {
	answer({ 'create.err': 'Unable to find image' });
	graphAccess.createGraph(request, (err) => {
		checkIncludes('an image that is not there', err, 'Unable to find image');
		checkEqual('then nothing is removed', commandsThatStart('rm'), []);
		next('', args);
	});
});

taskList.push((args, next) => {
	answer({ 'create.err': 'The container name "/somebodyElses" is already in use by container "x"' });
	graphAccess.createGraph(request, (err) => {
		checkEqual('a name in use', err, 'nameInUse');
		checkEqual('and nothing is removed', commandsThatStart('rm'), []);
		next('', args);
	});
});

taskList.push((args, next) => {
	answer({ 'create.out': `${madeId}\n`, 'start.err': 'port is already allocated', 'start.once': '' });
	graphAccess.createGraph(request, (err) => {
		checkIncludes('a graph that never gets ready', err, 'somebodyElses');
		const portList = commandsThatStart('create').map((oneCommand) => oneCommand.match(/:(\d+):7687/)[1]);
		checkEqual('a taken port: the next pair is tried', portList.length, 2);
		checkTrue('and it is another pair', portList[0] !== portList[1]);
		checkEqual('each is removed, by its ID', commandsThatStart('rm'), Array(2).fill(`rm --force --volumes ${madeId}`));
		checkTrue('the password is in no command', !readCommands().some((oneCommand) => /NEO4J_AUTH=/.test(oneCommand)));
		checkOnlyIds('create');
		next('', args);
	});
});

taskList.push((args, next) => {
	answer(oneGraphOfOurs);
	graphAccess.removeGraph({ graphName: 'somebodyElses' }, (removeErr) => {
		checkIncludes('remove: not ours', removeErr, 'there is no graph somebodyElses');
		graphAccess.openGraph({ graphName: 'somebodyElses' }, (openErr) => {
			checkIncludes('open: not ours', openErr, 'there is no graph somebodyElses');
			graphAccess.renameGraph({ graphName: 'somebodyElses', newGraphName: 'x' }, (renameErr) => {
				checkIncludes('rename: not ours', renameErr, 'there is no graph somebodyElses');
				checkTrue('docker was only asked', readCommands().every((oneCommand) => /^(ps|inspect) /.test(oneCommand)));
				next('', args);
			});
		});
	});
});

taskList.push((args, next) => {
	answer(oneGraphOfOurs);
	graphAccess.renameGraph({ graphName: 'ourGraph', newGraphName: 'newName' }, (renameErr) => {
		graphAccess.openGraph({ graphName: 'ourGraph' }, () => {
			graphAccess.removeGraph({ graphName: 'ourGraph' }, (removeErr) => {
				checkTrue('ours can be renamed and removed', !renameErr && !removeErr);
				checkEqual('rename', commandsThatStart('rename'), [`rename ${ourId} newName`]);
				checkEqual('start', commandsThatStart('start'), [`start ${ourId}`]);
				checkEqual('remove', commandsThatStart('rm'), [`rm --force --volumes ${ourId}`]);
				graphAccess.stopGraph({ graphName: 'ourGraph' }, (stopErr) => {
					checkEqual('stop', [stopErr, commandsThatStart('stop')], ['', [`stop ${ourId}`]]);
					graphAccess.stopGraph({ graphName: 'somebodyElses' }, (otherErr) => {
						checkIncludes('stop: not ours', otherErr, 'there is no graph somebodyElses');
						checkEqual('and it was left alone', commandsThatStart('stop').length, 1);
						next('', args);
					});
				});
			});
		});
	});
});

taskList.push((args, next) => {
	answer({ ...oneGraphOfOurs, 'create.err': 'enough' });
	graphAccess.createGraph(request, () => {
		checkIncludes("a stopped graph of ours keeps its ports", commandsThatStart('create')[0], ':7813:7687');
		answer({ ...oneGraphOfOurs, 'inspect.err': 'Error response from daemon: No such container: gone', 'inspect.out': ourContainer });
		graphAccess.listGraphs({}, (err, result) => {
			checkEqual('one that has just gone is no error', err, '');
			checkEqual('and the others are listed', result && result.graphList.map(({ graphName }) => graphName), ['ourGraph']);
			next('', args);
		});
	});
});

// --------------------------------------------------
// THE WATCHER, OF A PROGRAM THAT IS GONE ALREADY

taskList.push((args, next) => {
	answer({ 'created.out': `${madeId}\n` });
	const listFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'graphBuilder-'));
	const listFilePath = path.join(listFolder, 'unfinishedGraphs.txt');
	fs.writeFileSync(listFilePath, 'creationOne\n\n');
	const { pid } = spawnSync('/usr/bin/true');
	spawn(path.join(__dirname, '..', 'lib', 'watcher.sh'), [String(pid), listFilePath], { stdio: 'ignore' });
	setTimeout(() => {
		checkOnlyIds('watcher');
		checkEqual('it removes by ID', commandsThatStart('rm')[0], `rm --force --volumes ${madeId}`);
		checkTrue('what it looks for has our labels', commandsThatStart('ps').every((oneCommand) =>
			oneCommand.includes('label=educoreForge.program=graphBuilder') && oneCommand.includes('label=educoreForge.creationId=creationOne')));
		checkEqual('an empty line looks for nothing', commandsThatStart('ps').length, 2);
		checkTrue('it clears up after itself', !fs.existsSync(listFolder));
		next('', args);
	}, 6500);
});

pipeRunner(taskList.getList(), {}, (err) => {
	checkEqual('no error', err, '');
	finish();
	fs.rmSync(fakeFolder, { recursive: true });
});

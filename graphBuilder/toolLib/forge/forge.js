'use strict';

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const makeOpenStandard = require('./lib/openStandard');
const checkSnapshot = require('./lib/checkSnapshot');
const makeReadStandard = require('./lib/readStandard');
const { settleVersion } = require('./lib/settleVersion');
const makeBuildNodes = require('./lib/buildNodes');
const { addEmbedTextNodes } = require('./lib/addEmbedTextNodes');
const { numberSequences } = require('./lib/numberSequences');
const { settleParents } = require('./lib/settleParents');
const makeDescribeHub = require('./lib/describeHub');
const { makeHubCards } = require('./lib/hubCards/hubCards');
const { pointToVectors } = require('./lib/pointToVectors');
const { writeBaseBlock } = require('./lib/writeBaseBlock');
const { faultText } = require('./lib/faultText');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ callPlugin, settings }) => {
		const openStandard = makeOpenStandard({ callPlugin, settings });
		const readStandard = makeReadStandard({ callPlugin });
		const buildNodes = makeBuildNodes({ callPlugin });
		const describeHub = makeDescribeHub({ callPlugin });

		// A step that waits for something, and a step that only works it out. Each adds what it gives to what is passed along.
		const waitingStep = (stepFunction) => (args, next) => {
			stepFunction(args, (err, result) => next(err, { ...args, ...result }));
		};
		const plainStep = (stepFunction) => (args, next) => {
			const { faultList = [], ...result } = stepFunction(args);
			next(faultText({ faultList }), { ...args, ...result });
		};

		// --------------------------------------------------
		// MAKE THE BLOCKS IN MEMORY

		const makeBlocks = ({ standardKey }, callback) => {
			const taskList = new taskListPlus();

			taskList.push(waitingStep(openStandard));
			taskList.push(waitingStep(checkSnapshot));
			taskList.push(waitingStep(readStandard));
			taskList.push(plainStep(settleVersion));
			taskList.push(waitingStep(buildNodes));
			taskList.push(plainStep(addEmbedTextNodes));
			taskList.push(plainStep(numberSequences));
			taskList.push(plainStep(settleParents));
			taskList.push(waitingStep(describeHub));
			taskList.push(plainStep(makeHubCards));
			taskList.push(plainStep(pointToVectors));
			taskList.push(plainStep(writeBaseBlock));

			pipeRunner(taskList.getList(), { standardKey, embedder: settings.embedder }, (err, args) => {
				if (err) {
					callback(`${moduleName}: ${standardKey}: ${err}`);
					return;
				}
				callback('', args);
			});
		};

		return { makeBlocks };
	};

module.exports = moduleFunction({ moduleName });

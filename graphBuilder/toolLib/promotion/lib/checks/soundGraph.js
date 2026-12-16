'use strict';

const { validate } = require('../../../../frameworkLib/validators/graph/graph');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// The graph keeps its own rules, and replay's count of it didn't fail.
const soundGraph = ({ graphHandle, graphFacts }, callback) => {
	validate({ graphHandle }, (err, result) => {
		if (err) {
			callback(`${moduleName}: ${err}`);
			return;
		}
		const { verdict, detail } = graphFacts.forgeCensus;
		callback('', {
			reasonList: [
				...result.problemList.map(
					({ ruleName, message, count, exampleList }) =>
						`${ruleName}: ${message}: ${count}, such as ${exampleList.slice(0, 3).join(', ')}`
				),
				...(verdict === 'fail' ? [`replay's count failed: ${detail}`] : []),
			],
		});
	});
};

module.exports = soundGraph;

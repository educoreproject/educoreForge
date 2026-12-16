'use strict';

// The vectors that base blocks point to.

const { attempt } = require('./attempt');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ database }) => {
		const getVectorList = ({ vectorIdList }, callback) => {
			const readRows = () => {
				const statement = database.prepare('SELECT vectorId, vector AS vectorBuffer FROM vectors WHERE vectorId = ?');
				return vectorIdList.map((vectorId) => statement.get(vectorId));
			};

			attempt({ doing: `${moduleName}: reading ${vectorIdList.length} vectors`, work: readRows }, (err, vectorList) => {
				if (err) {
					callback(err);
					return;
				}
				const missingList = vectorIdList.filter((vectorId, index) => !vectorList[index]);
				if (missingList.length > 0) {
					callback(`${moduleName}: ${missingList.length} vectors are not there, the first of them ${missingList[0]}`);
					return;
				}
				callback('', vectorList);
			});
		};

		return { getVectorList };
	};

module.exports = moduleFunction({ moduleName });

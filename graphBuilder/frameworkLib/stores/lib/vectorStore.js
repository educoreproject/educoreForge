'use strict';

// The vectors that base blocks point to.

const { attempt } = require('./attempt');
const { sha256 } = require('./sha256');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ database }) => {
		const getVectorList = ({ vectorIdList }, callback) => {
			const readRows = () => {
				const statement = database.prepare('SELECT vectorId, vector AS vectorBuffer, vectorHash FROM vectors WHERE vectorId = ?');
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
				const damaged = vectorList.find(({ vectorBuffer, vectorHash }) => sha256(vectorBuffer) !== vectorHash);
				if (damaged) {
					callback(`${moduleName}: the vector ${damaged.vectorId} does not have the hash ${damaged.vectorHash}`);
					return;
				}
				callback('', vectorList.map(({ vectorId, vectorBuffer }) => ({ vectorId, vectorBuffer })));
			});
		};

		// Every column, for the published address file, which keeps each vector with what it was made from.
		const getVectorRecordList = ({ vectorIdList }, callback) => {
			const readRows = () => {
				const statement = database.prepare(
					'SELECT vectorId, modelVersion, dims, dtype, inputText, vector, vectorHash FROM vectors WHERE vectorId = ?',
				);
				return vectorIdList.map((vectorId) => statement.get(vectorId));
			};

			attempt({ doing: `${moduleName}: reading ${vectorIdList.length} vector records`, work: readRows }, (err, vectorRecordList) => {
				if (err) {
					callback(err);
					return;
				}
				const missingList = vectorIdList.filter((vectorId, index) => !vectorRecordList[index]);
				if (missingList.length > 0) {
					callback(`${moduleName}: ${missingList.length} vectors are not there, the first of them ${missingList[0]}`);
					return;
				}
				const damaged = vectorRecordList.find(({ vector, vectorHash }) => sha256(vector) !== vectorHash);
				if (damaged) {
					callback(`${moduleName}: the vector ${damaged.vectorId} does not have the hash ${damaged.vectorHash}`);
					return;
				}
				callback('', vectorRecordList);
			});
		};

		return { getVectorList, getVectorRecordList };
	};

module.exports = moduleFunction({ moduleName });

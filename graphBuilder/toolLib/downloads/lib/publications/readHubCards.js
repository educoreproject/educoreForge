'use strict';

// Every hub card of a manifest, read from its standards' base blocks. The store is read only.
//
//     readHubCards({ stores, manifest }, callback)  ->  callback(err, { hubList: [{ standardKey, cardList }] })
//
// manifest is what stores.getManifest gives. A hub is a standard whose base block holds hub cards (HubReference nodes);
// no hub is named, so every base block is read, one line at a time, never as one string (one is ~476 MB).

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { readBlockText } = require('../../../../frameworkLib/validators/lib/blockText/lib/readBlockText');
const { hubCardLabel } = require('./hubCardFiles');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const baseBlockType = 'standardBase';
const standardKeyOfSubject = (subject) => subject.split('@')[0];
const ignore = () => {};

const readHubCards = ({ stores, manifest }, callback) => {
	const baseMemberList = manifest.memberList.filter(({ blockType }) => blockType === baseBlockType);
	const taskList = new taskListPlus();
	baseMemberList.forEach(({ schemaBlockRefId, subject }) => {
		taskList.push((args, next) => {
			stores.getBlock({ schemaBlockRefId }, (err, blockRow) => {
				if (err) {
					next(`${moduleName}: ${subject}: ${err}`);
					return;
				}
				const cardList = [];
				readBlockText({
					blockBuffer: blockRow.blockBuffer,
					onHeader: ignore,
					onEdge: ignore,
					onNode: (node) => {
						if (node.labels.includes(hubCardLabel)) {
							cardList.push(node.propertyByName);
						}
					},
				});
				next('', cardList.length === 0 ? args : { hubList: [...args.hubList, { standardKey: standardKeyOfSubject(subject), cardList }] });
			});
		});
	});
	pipeRunner(taskList.getList(), { hubList: [] }, (err, { hubList } = {}) => {
		if (err) {
			callback(err);
			return;
		}
		if (hubList.length === 0) {
			callback(`${moduleName}: no base block of the manifest holds a hub card`);
			return;
		}
		callback('', { hubList });
	});
};

module.exports = { readHubCards };

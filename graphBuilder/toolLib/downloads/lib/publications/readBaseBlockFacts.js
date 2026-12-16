'use strict';

// What the downloads need from a manifest's base blocks, read in one pass. The store is read only.
//
//     readBaseBlockFacts({ stores, manifest, subjectLabelPropertyNameByStandardKey }, callback)
//       ->  callback(err, { hubList: [{ standardKey, cardList }], cardByStableId, subjectLabelByStableId })
//
// A hub is a standard whose base block holds hub cards (HubReference nodes); no hub is named, so every base block is
// read, one line at a time, never as one string (one is ~476 MB). cardByStableId gives each card's { uri, name } for a
// set's object columns. subjectLabelByStableId gives an element's own name, read verbatim (its first value) from the
// property its standard's downloads rule names; a standard with no such property gives no labels.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { readBlockText } = require('../../../../frameworkLib/validators/lib/blockText/lib/readBlockText');
const { hubCardLabel } = require('./hubCardFiles');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const baseBlockType = 'standardBase';
const standardKeyOfSubject = (subject) => subject.split('@')[0];
const prefixOf = (stableId) => stableId.slice(0, Math.max(stableId.indexOf(':'), 0));
const firstValueOf = (propertyValue) => (Array.isArray(propertyValue) ? propertyValue[0] : propertyValue);
const ignore = () => {};

const readBaseBlockFacts = ({ stores, manifest, subjectLabelPropertyNameByStandardKey }, callback) => {
	const baseMemberList = manifest.memberList.filter(({ blockType }) => blockType === baseBlockType);
	const cardByStableId = {};
	const subjectLabelByStableId = {};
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
					onNode: ({ stableId, labels, propertyByName }) => {
						if (labels.includes(hubCardLabel)) {
							cardList.push(propertyByName);
							cardByStableId[stableId] = { uri: propertyByName.uri, name: firstValueOf(propertyByName.name) };
							return;
						}
						const labelPropertyName = subjectLabelPropertyNameByStandardKey[prefixOf(stableId)];
						const label = labelPropertyName ? firstValueOf(propertyByName[labelPropertyName]) : undefined;
						if (typeof label === 'string' && label.length > 0) {
							subjectLabelByStableId[stableId] = label;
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
		callback('', { hubList, cardByStableId, subjectLabelByStableId });
	});
};

module.exports = { readBaseBlockFacts };

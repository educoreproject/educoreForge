'use strict';

// The mapping-layer files and the hub card files of one manifest, rendered from the store and the record of published
// addresses, both read only. The bench and -makeDownloads call this same function, so what the bench compares is what
// the downloads write.
//
//     renderPublications({ stores, manifestId, downloadRules }, callback)  ->  callback(err, { fileList, hubFileList, layerVersionList })
//
// fileList: [{ relativePath, contentText }], paths under mappingLayers/ and hubCards/. hubFileList: one entry per hub
// release (for the listing). layerVersionList: one entry per rendered set (for the listing).

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const rules = require('./layerSetRules.json');
const { readBaseBlockFacts } = require('./readBaseBlockFacts');
const { hubCardFilesOf } = require('./hubCardFiles');
const { machineMemberRowsOf } = require('./machineMemberRows');
const { machineSetTextOf, curatedSetTextOf } = require('./layerSetText');
const { registryTextOf, siteRegistryTextOf, contextTextListOf, effectiveStatusOf } = require('./layerRegistryText');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const mappingLayersFolderName = 'mappingLayers';
const hubCardsFolderName = 'hubCards';

const parseJson = (text) => {
	try {
		return { parsed: JSON.parse(text) };
	} catch (parseError) {
		return { error: parseError.message };
	}
};

// How each kind of layer version is rendered, by how its content id was made.
const renderVersionByContentIdBasis = {
	sortedMemberBlockHashList: ({ stores, layer, version, baseFacts, memberRowsByBlockHash }, callback) => {
		const taskList = new taskListPlus();
		version.memberBlockList.forEach((member) => {
			taskList.push((args, next) => {
				if (memberRowsByBlockHash.has(member.decisionBlockHash)) {
					next('', { memberRowsList: [...args.memberRowsList, memberRowsByBlockHash.get(member.decisionBlockHash)] });
					return;
				}
				stores.getDecisions({ decisionBlockHash: member.decisionBlockHash }, (err, { decisionBuffer } = {}) => {
					if (err) {
						next(err);
						return;
					}
					const read = parseJson(decisionBuffer.toString('utf8'));
					if (read.error) {
						next(`${moduleName}: decisions ${member.decisionBlockHash}: ${read.error}`);
						return;
					}
					const made = machineMemberRowsOf({ member, decisionBlock: read.parsed, cardByStableId: baseFacts.cardByStableId, subjectLabelByStableId: baseFacts.subjectLabelByStableId });
					if (made.error) {
						next(`${moduleName}: ${layer.layerKey}/${version.versionTag}: ${made.error}`);
						return;
					}
					memberRowsByBlockHash.set(member.decisionBlockHash, made.memberRows);
					next('', { memberRowsList: [...args.memberRowsList, made.memberRows] });
				});
			});
		});
		pipeRunner(taskList.getList(), { memberRowsList: [] }, (err, { memberRowsList } = {}) => {
			if (err) {
				callback(err);
				return;
			}
			const made = machineSetTextOf({ layer, version, memberRowsList });
			callback(made.error || '', made.error ? undefined : made);
		});
	},
	frozenSetBytes: ({ stores, layer, version, baseFacts }, callback) => {
		if (!version.wholeSetBlock) {
			callback(`${moduleName}: ${layer.layerKey}/${version.versionTag} keeps its set in no block`);
			return;
		}
		stores.getDecisions({ decisionBlockHash: version.wholeSetBlock.decisionBlockHash }, (err, { decisionBuffer } = {}) => {
			if (err) {
				callback(err);
				return;
			}
			const made = curatedSetTextOf({ layer, version, wholeSetText: decisionBuffer.toString('utf8'), subjectLabelByStableId: baseFacts.subjectLabelByStableId });
			callback(made.error || '', made.error ? undefined : made);
		});
	},
};

const renderLayer = ({ stores, layer, baseFacts, memberRowsByBlockHash }, callback) => {
	const layerFolder = `${mappingLayersFolderName}/${rules.layerFolderName}/${layer.layerKey}`;
	const taskList = new taskListPlus();
	layer.versionList.forEach((version) => {
		taskList.push((args, next) => {
			const renderVersion = renderVersionByContentIdBasis[version.contentIdBasis];
			if (!renderVersion) {
				next(`${moduleName}: ${layer.layerKey}/${version.versionTag} has contentIdBasis '${version.contentIdBasis}'; the known ones are ${Object.keys(renderVersionByContentIdBasis).join(', ')}`);
				return;
			}
			renderVersion({ stores, layer, version, baseFacts, memberRowsByBlockHash }, (err, rendered) => {
				if (err) {
					next(err);
					return;
				}
				const contexts = contextTextListOf({ layer, version, ...rendered });
				if (contexts.error) {
					next(`${moduleName}: ${layer.layerKey}/${version.versionTag}: ${contexts.error}`);
					return;
				}
				const versionFolder = `${layerFolder}/${version.versionTag}`;
				next('', {
					fileList: [
						...args.fileList,
						{ relativePath: `${versionFolder}/${rules.setFileName}`, contentText: rendered.setText },
						...contexts.contextList.map(({ standardKey, documentText }) => ({ relativePath: `${versionFolder}/${rules.contextFolderName}/${standardKey}.jsonld`, contentText: documentText })),
					],
					localNameByVersionTag: { ...args.localNameByVersionTag, [version.versionTag]: `${version.versionTag}/${rules.setFileName}` },
					layerVersionList: [
						...args.layerVersionList,
						{ layerKey: layer.layerKey, versionTag: version.versionTag, layerTitle: layer.displayName, rowCount: rendered.rowCount, ...effectiveStatusOf({ layer, version }) },
					],
				});
			});
		});
	});
	pipeRunner(taskList.getList(), { fileList: [], localNameByVersionTag: {}, layerVersionList: [] }, (err, { fileList, localNameByVersionTag, layerVersionList } = {}) => {
		if (err) {
			callback(err);
			return;
		}
		const registry = registryTextOf({ layer, localNameByVersionTag });
		if (registry.error) {
			callback(`${moduleName}: ${registry.error}`);
			return;
		}
		callback('', { fileList: [...fileList, { relativePath: `${layerFolder}/${rules.registryFileName}`, contentText: registry.documentText }], layerVersionList });
	});
};

const renderPublications = ({ stores, manifestId, downloadRules }, callback) => {
	const subjectLabelPropertyNameByStandardKey = Object.fromEntries(
		downloadRules.offeredStandardList.filter(({ subjectLabelPropertyName }) => subjectLabelPropertyName).map(({ standardKey, subjectLabelPropertyName }) => [standardKey, subjectLabelPropertyName])
	);
	const heldStandardKeyList = downloadRules.licenceHoldList.map(({ standardKey }) => standardKey);
	const memberRowsByBlockHash = new Map();
	const taskList = new taskListPlus();

	taskList.push((args, next) => stores.getManifest({ manifestId }, (err, manifest) => next(err, { ...args, manifest })));
	taskList.push((args, next) =>
		readBaseBlockFacts({ stores, manifest: args.manifest, subjectLabelPropertyNameByStandardKey }, (err, baseFacts) => next(err, { ...args, baseFacts }))
	);
	taskList.push((args, next) => {
		const made = hubCardFilesOf({ hubList: args.baseFacts.hubList, heldStandardKeyList });
		if (made.fault) {
			next(`${moduleName}: ${made.fault}`);
			return;
		}
		const hubFileList = made.hubFileList.map(({ csvText, jsonLdText, ...release }) => release);
		const fileList = made.hubFileList.flatMap(({ hubSegment, hubReleaseSegment, csvText, jsonLdText }) => [
			{ relativePath: `${hubCardsFolderName}/${hubSegment}/${hubReleaseSegment}/cards.csv`, contentText: csvText },
			{ relativePath: `${hubCardsFolderName}/${hubSegment}/${hubReleaseSegment}/cards.jsonld`, contentText: jsonLdText },
		]);
		next('', { ...args, hubFileList, fileList });
	});
	taskList.push((args, next) => stores.readLayerRegistry({}, (err, { layerList } = {}) => next(err, { ...args, layerList })));
	taskList.push((args, next) => {
		const layerTaskList = new taskListPlus();
		args.layerList.forEach((layer) => {
			layerTaskList.push((layerArgs, layerNext) =>
				renderLayer({ stores, layer, baseFacts: args.baseFacts, memberRowsByBlockHash }, (err, rendered) =>
					layerNext(err, err ? undefined : { fileList: [...layerArgs.fileList, ...rendered.fileList], layerVersionList: [...layerArgs.layerVersionList, ...rendered.layerVersionList] })
				)
			);
		});
		pipeRunner(layerTaskList.getList(), { fileList: [], layerVersionList: [] }, (err, rendered) => next(err, { ...args, layerRendering: rendered }));
	});
	taskList.push((args, next) => {
		const siteRegistry = siteRegistryTextOf({ layerKeyList: args.layerList.map(({ layerKey }) => layerKey) });
		if (siteRegistry.error) {
			next(`${moduleName}: ${siteRegistry.error}`);
			return;
		}
		next('', {
			...args,
			fileList: [...args.fileList, ...args.layerRendering.fileList, { relativePath: `${mappingLayersFolderName}/${rules.siteRegistryRelativePath}`, contentText: siteRegistry.documentText }],
		});
	});

	pipeRunner(taskList.getList(), {}, (err, args) => {
		if (err) {
			callback(err);
			return;
		}
		callback('', { fileList: args.fileList, hubFileList: args.hubFileList, layerVersionList: args.layerRendering.layerVersionList });
	});
};

module.exports = { renderPublications };

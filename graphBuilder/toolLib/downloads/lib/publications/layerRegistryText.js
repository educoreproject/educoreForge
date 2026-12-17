'use strict';

// The documents beside the sets: each layer's SSSOM mapping registry, the site registry that imports them all, and one
// JSON-LD context per (layer version, standard). Ported from the old layerPublication.js.
//
//     registryTextOf({ layer, localNameByVersionTag })  ->  { documentText } or { error }
//     siteRegistryTextOf({ layerKeyList })             ->  { documentText } or { error }
//     contextTextListOf({ layer, version, subjectStableIdListByStandardKey, standardNameByStandardKey, standardVersionByStandardKey })
//                                                       ->  { contextList: [{ standardKey, documentText }] } or { error }
//
// A layer is what readLayerRegistry gives: its versions, each with its status at publication, and its later status changes.

const rules = require('./layerSetRules.json');
const { layerAddressOf, layerVersionAddressOf, layerContentAddressOf, siteRegistryAddress, elementAddressOf, encodePiece, prefixOf } = require('./layerAddresses');

const byCodePoint = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const yamlScalar = (value) => JSON.stringify(String(value));

const firstFault = (resultList) => resultList.find(({ error }) => error);

// The status a version has now: its last later change, else the one it was published with; and the date of that.
const effectiveStatusOf = ({ layer, version }) => {
	const changeList = layer.statusChangeList.filter(({ versionTag }) => versionTag === version.versionTag);
	const lastChange = changeList[changeList.length - 1];
	return lastChange
		? { registrationStatus: lastChange.registrationStatus, statusDate: lastChange.changedAt.slice(0, 10) }
		: { registrationStatus: version.registrationStatus, statusDate: version.publishedAt.slice(0, 10) };
};

const registryTextOf = ({ layer, localNameByVersionTag }) => {
	const layerMade = layerAddressOf({ layerKey: layer.layerKey });
	if (layerMade.error) {
		return layerMade;
	}
	if (layer.versionList.length === 0) {
		return { error: `the layer ${layer.layerKey} has no version to list` };
	}
	const referenceLineList = [];
	for (const version of layer.versionList) {
		const versionMade = layerVersionAddressOf({ layerKey: layer.layerKey, versionTag: version.versionTag });
		const contentMade = layerContentAddressOf({ layerKey: layer.layerKey, contentId: version.contentId });
		const fault = firstFault([versionMade, contentMade]);
		if (fault) {
			return { error: fault.error };
		}
		const localName = localNameByVersionTag[version.versionTag];
		if (!localName) {
			return { error: `no set is named for ${layer.layerKey}/${version.versionTag}` };
		}
		const { registrationStatus, statusDate } = effectiveStatusOf({ layer, version });
		if (!rules.registrationStatusList.includes(registrationStatus)) {
			return { error: `${layer.layerKey}/${version.versionTag} has the status '${registrationStatus}'; the statuses are ${rules.registrationStatusList.join(', ')}` };
		}
		referenceLineList.push(
			`  - mapping_set_id: ${yamlScalar(versionMade.layerVersionAddress)}`,
			`    mirror_from: ${yamlScalar(contentMade.layerContentAddress)}`,
			`    mapping_set_group: ${yamlScalar(registrationStatus)}`,
			`    last_updated: ${yamlScalar(statusDate)}`,
			`    local_name: ${yamlScalar(localName)}`
		);
	}
	const lineList = [
		`mapping_registry_id: ${yamlScalar(layerMade.layerAddress)}`,
		`mapping_registry_title: ${yamlScalar(layer.displayName)}`,
		`mapping_registry_description: ${yamlScalar(rules.registryDescriptionText)}`,
		'mapping_set_references:',
		...referenceLineList,
	];
	return { documentText: `${lineList.join('\n')}\n` };
};

const siteRegistryTextOf = ({ layerKeyList }) => {
	const layerMadeList = layerKeyList.map((layerKey) => layerAddressOf({ layerKey }));
	const fault = firstFault(layerMadeList);
	if (fault) {
		return { error: fault.error };
	}
	const lineList = [
		`mapping_registry_id: ${yamlScalar(siteRegistryAddress)}`,
		`mapping_registry_title: ${yamlScalar(rules.siteRegistryTitleText)}`,
		`mapping_registry_description: ${yamlScalar(rules.siteRegistryDescriptionText)}`,
		'imports:',
		...layerMadeList.map(({ layerAddress }) => `  - ${yamlScalar(layerAddress)}`),
	];
	return { documentText: `${lineList.join('\n')}\n` };
};

// One context per standard, named for its key. A term is the element's local part when the stableId's prefix is the
// standard's key (the old spelling, kept byte for byte), else the whole stableId, so asn:Leaf and skos:Leaf stay two terms;
// either is encoded as one piece with ':' escaped (a term holding ':' or '/' would be read as an address). It names the
// element's interpretation under this layer version.
const termTextOf = ({ standardKey, stableId }) => {
	const termSource = prefixOf(stableId) === standardKey ? stableId.slice(standardKey.length + 1) : stableId;
	const made = encodePiece(termSource);
	return made.error ? made : { termText: made.pieceText.split(':').join(rules.contextTermColonEscape) };
};

const contextTextListOf = ({ layer, version, subjectStableIdListByStandardKey, standardNameByStandardKey, standardVersionByStandardKey }) => {
	const contextList = [];
	for (const standardKey of Object.keys(subjectStableIdListByStandardKey).sort(byCodePoint)) {
		const standardName = standardNameByStandardKey[standardKey];
		const standardVersion = standardVersionByStandardKey[standardKey];
		if (!standardName || !standardVersion) {
			return { error: `the standard ${standardKey} has no name or version for its context` };
		}
		const definitionByTerm = {};
		for (const stableId of subjectStableIdListByStandardKey[standardKey]) {
			const termMade = termTextOf({ standardKey, stableId });
			const interpretationMade = elementAddressOf({ standardName, standardVersion, stableId, layerKey: layer.layerKey, versionTag: version.versionTag });
			const fault = firstFault([termMade, interpretationMade]);
			if (fault) {
				return { error: fault.error };
			}
			if (definitionByTerm[termMade.termText] !== undefined) {
				return { error: `two elements of ${standardKey} give the term ${termMade.termText}` };
			}
			definitionByTerm[termMade.termText] = { '@id': interpretationMade.elementAddress };
		}
		contextList.push({ standardKey, documentText: `${JSON.stringify({ '@context': { '@version': 1.1, ...definitionByTerm } }, null, '\t')}\n` });
	}
	return { contextList };
};

module.exports = { registryTextOf, siteRegistryTextOf, contextTextListOf, effectiveStatusOf };

'use strict';

// The text of one layer version's set: SSSOM/TSV with a YAML header. A machine version is rendered from its member rows; a
// curated version from its stored whole set, whose bytes are its content id. Ported from the old layerPublication.js.
//
//     machineSetTextOf({ layer, version, memberRowsList })                       ->  { setText, rowCount, subjectStableIdListByStandardKey, standardNameByStandardKey, standardVersionByStandardKey } or { error }
//     curatedSetTextOf({ layer, version, wholeSetText, subjectLabelByStableId }) ->  the same
//
// Only the unfiltered public rendering is written: its sets say public_filter "none".

const rules = require('./layerSetRules.json');
const { parseSssomText } = require('../../../../frameworkLib/sssom/parseSssomText');
const { subjectCurieOf, recordIdOf, layerVersionAddressOf, edcCurieOf, sha256 } = require('./layerAddresses');

const byCodePoint = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const isText = (value) => typeof value === 'string' && value.length > 0;
const yamlScalar = (value) => JSON.stringify(String(value));
const tsvCell = (value) => (value === undefined || value === null ? '' : String(value).replace(/[\t\r\n]/g, ' '));
const curieMapLinePattern = /^#  ([A-Za-z_][A-Za-z0-9_]*): (".*")$/;

// Each subject under the standard it belongs to: a machine member's standard is its pair's (the block says it), never the
// stableId's prefix, which need not be the standard's key (CTDL-ASN's subjects carry asn:, ceasn: and skos:).
const stableIdListByStandardKeyOf = (subjectList) => {
	const stableIdSetByStandardKey = {};
	subjectList.forEach(({ standardKey, subjectStableId }) => {
		stableIdSetByStandardKey[standardKey] = (stableIdSetByStandardKey[standardKey] || new Set()).add(subjectStableId);
	});
	return Object.fromEntries(Object.entries(stableIdSetByStandardKey).map(([standardKey, stableIdSet]) => [standardKey, [...stableIdSet].sort(byCodePoint)]));
};

const withSubjectLabelColumn = (columnList) =>
	columnList.includes(rules.subjectLabelColumn) ? columnList : columnList.flatMap((column) => (column === rules.subjectLabelFollowsColumn ? [column, rules.subjectLabelColumn] : [column]));

const listLines = (slotName, valueList) => [`#${slotName}:`, ...valueList.map((value) => `#  - ${yamlScalar(value)}`)];

const extensionLines = (slotNameList) => [
	'#extension_definitions:',
	...slotNameList.flatMap((slotName) => [
		`#  - slot_name: ${yamlScalar(slotName)}`,
		`#    property: ${yamlScalar(`${rules.extensionPropertyStart}${slotName}`)}`,
		`#    type_hint: ${yamlScalar(rules.extensionTypeHint)}`,
	]),
];

const renderingOfText = ({ versionAddress, version }) =>
	JSON.stringify({ layerVersion: versionAddress, contentId: version.contentId, contentIdBasis: version.contentIdBasis, renderedBy: rules.renderedBy, statusNote: rules.statusNoteText });

const assembleSetText = ({ versionAddress, version, layer, curieMap, legacyCurieMap, headerExtraLineList, extensionSlotNameList, seeAlsoList, columnList, rowList }) => {
	const headerLineList = [
		'#curie_map:',
		...Object.keys(curieMap)
			.sort(byCodePoint)
			.map((prefix) => `#  ${prefix}: ${yamlScalar(curieMap[prefix])}`),
		`#mapping_set_id: ${yamlScalar(versionAddress)}`,
		`#mapping_set_version: ${yamlScalar(version.versionTag)}`,
		`#mapping_set_title: ${yamlScalar(`${layer.displayName}, version ${version.versionTag}`)}`,
		...(isText(version.copiedFromLayerVersion) ? listLines('mapping_set_source', [version.copiedFromLayerVersion]) : []),
		...listLines('see_also', seeAlsoList),
		`#sssom_version: ${yamlScalar(rules.sssomVersion)}`,
		...extensionLines([...extensionSlotNameList, rules.publicFilterSlotName]),
		...headerExtraLineList,
		`#sssom_schema_release: ${yamlScalar(rules.sssomSchemaReleaseText)}`,
		`#legacy_curie_map: ${yamlScalar(JSON.stringify(legacyCurieMap))}`,
		`#rendering_of: ${yamlScalar(renderingOfText({ versionAddress, version }))}`,
		`#${rules.publicFilterSlotName}: ${yamlScalar(rules.publicFilterNoneText)}`,
	];
	const bodyText = `${columnList.join('\t')}\n${rowList.map((row) => columnList.map((column) => tsvCell(row[column])).join('\t')).join('\n')}${rowList.length ? '\n' : ''}`;
	return `${headerLineList.join('\n')}\n${bodyText}`;
};

const machineSetTextOf = ({ layer, version, memberRowsList }) => {
	if (memberRowsList.length !== version.memberBlockList.length || memberRowsList.some((memberRows, index) => memberRows.member.decisionBlockHash !== version.memberBlockList[index].decisionBlockHash)) {
		return { error: `${layer.layerKey}/${version.versionTag}: every member block is rendered, in registry order` };
	}
	const versionMade = layerVersionAddressOf({ layerKey: layer.layerKey, versionTag: version.versionTag });
	if (versionMade.error) {
		return versionMade;
	}
	const curieMap = { [rules.urnPrefix]: `${rules.urnPrefix}:`, [rules.edcPrefix]: rules.addressStart };
	const legacyCurieMap = {};
	for (const memberRows of memberRowsList) {
		const clashPrefix = Object.keys(memberRows.subjectExpansionByPrefix).find((prefix) => curieMap[prefix] !== undefined && curieMap[prefix] !== memberRows.subjectExpansionByPrefix[prefix]);
		if (clashPrefix !== undefined) {
			return { error: `${layer.layerKey}/${version.versionTag}: the subject prefix '${clashPrefix}' expands two ways in one version` };
		}
		Object.keys(memberRows.subjectExpansionByPrefix).forEach((prefix) => {
			curieMap[prefix] = memberRows.subjectExpansionByPrefix[prefix];
			legacyCurieMap[prefix] = rules.legacySubjectExpansionPattern.replace('{standardKey}', memberRows.standardKey);
		});
	}
	const conditionalOrder = [rules.judgedSubjectColumn, ...Object.values(rules.judgeSummaryColumnByName), rules.rationaleColumn];
	const conditionalColumnList = conditionalOrder.filter((column) => memberRowsList.some((memberRows) => memberRows.conditionalColumnList.includes(column)));
	const hasNoTermFound = memberRowsList.some((memberRows) => memberRows.hasNoTermFound);
	const columnList = [...withSubjectLabelColumn(rules.machineColumnList), ...conditionalColumnList, rules.recordIdColumn, ...(hasNoTermFound ? rules.noTermFound.columnList : [])];
	const rowList = memberRowsList.flatMap((memberRows) => memberRows.rowList.map(({ row }) => row));
	const memberBlockList = memberRowsList.map((memberRows) => ({
		...memberRows.member,
		standardKey: memberRows.standardKey,
		...memberRows.blockHeaderSummary,
		rowCount: memberRows.rowList.length,
		rowsInThisFile: true,
	}));
	const setText = assembleSetText({
		versionAddress: versionMade.layerVersionAddress,
		version,
		layer,
		curieMap,
		legacyCurieMap,
		headerExtraLineList: ['#creator_id:', `#  - ${yamlScalar(edcCurieOf(version.authorAgentIri))}`, `#member_block_list: ${yamlScalar(JSON.stringify(memberBlockList))}`],
		extensionSlotNameList: [...rules.machineLeadingExtensionSlotNameList, ...conditionalColumnList, ...rules.setExtensionSlotNameList, ...rules.machineOnlyExtensionSlotNameList],
		seeAlsoList: version.memberBlockList.map(({ decisionBlockHash }) => `${rules.mappingSetIdUrnStart}${decisionBlockHash}`),
		columnList,
		rowList,
	});
	return {
		setText,
		rowCount: rowList.length,
		subjectStableIdListByStandardKey: stableIdListByStandardKeyOf(memberRowsList.flatMap((memberRows) => memberRows.rowList.map(({ subjectStableId }) => ({ standardKey: memberRows.standardKey, subjectStableId })))),
		standardNameByStandardKey: Object.fromEntries(memberRowsList.map((memberRows) => [memberRows.standardKey, memberRows.standardName])),
		standardVersionByStandardKey: Object.fromEntries(memberRowsList.map((memberRows) => [memberRows.standardKey, memberRows.standardVersion])),
	};
};

const curatedSetTextOf = ({ layer, version, wholeSetText, subjectLabelByStableId }) => {
	if (sha256(wholeSetText) !== version.contentId) {
		return { error: `${layer.layerKey}/${version.versionTag}: the stored set hashes to ${sha256(wholeSetText)}, not the content id ${version.contentId}` };
	}
	const parsed = parseSssomText(wholeSetText);
	if (parsed.error) {
		return { error: `${layer.layerKey}/${version.versionTag}: ${parsed.error}` };
	}
	if (layer.hubList.length !== 1) {
		return { error: `${layer.layerKey} names ${layer.hubList.length} hubs; a curated set answers one` };
	}
	const versionMade = layerVersionAddressOf({ layerKey: layer.layerKey, versionTag: version.versionTag });
	if (versionMade.error) {
		return versionMade;
	}
	const hub = layer.hubList[0];
	const standardByStandardKey = Object.fromEntries(layer.standardList.map((standard) => [standard.standardKey, standard]));
	// A row names its standard in subject_source, matched against the layer's sourceIri as publishing matches it; the
	// subject's prefix need not be the standard's key.
	const standardBySourceIri = Object.fromEntries(layer.standardList.map((standard) => [standard.sourceIri, standard]));
	const objectSourceVersion = parsed.headerScalarOf('object_source_version');
	const curieMap = { [rules.urnPrefix]: `${rules.urnPrefix}:` };
	const legacyCurieMap = {};
	const standardNameByStandardKey = {};
	const standardVersionByStandardKey = {};
	const rowList = [];
	for (const [rowIndex, row] of parsed.rowList.entries()) {
		const standard = standardBySourceIri[row.subject_source];
		if (standard === undefined || !isText(row.subject_source_version)) {
			return { error: `${layer.layerKey} row ${rowIndex + 1}: the subject ${row.subject_id} has subject_source ${row.subject_source}, which the layer does not list, or no subject_source_version` };
		}
		const { standardKey } = standard;
		const subjectMade = subjectCurieOf({ stableId: row.subject_id, standardName: standard.standardName, standardVersion: row.subject_source_version, standardKey });
		if (subjectMade.error) {
			return { error: `${layer.layerKey} row ${rowIndex + 1}: ${subjectMade.error}` };
		}
		const authorList = isText(row.author_id) ? row.author_id.split(rules.authorIdSeparator) : [];
		if (authorList.length !== 1 || !/^https?:\/\//.test(authorList[0])) {
			return { error: `${layer.layerKey} row ${rowIndex + 1}: a curated row carries author_id ${JSON.stringify(row.author_id)}; its record_id takes exactly one author address` };
		}
		const recordMade = recordIdOf({
			decisionBlockHash: version.contentId,
			subject: { stableId: row.subject_id, standardName: standard.standardName, standardVersion: row.subject_source_version },
			predicateCurie: row.predicate_id,
			object: { stableId: row.object_id, standardName: hub.hubName, standardVersion: objectSourceVersion },
			authorAddress: authorList[0],
		});
		if (recordMade.error) {
			return { error: `${layer.layerKey} row ${rowIndex + 1}: ${recordMade.error}` };
		}
		curieMap[subjectMade.prefix] = subjectMade.expansion;
		legacyCurieMap[subjectMade.prefix] = row.subject_source;
		standardNameByStandardKey[standardKey] = standard.standardName;
		standardVersionByStandardKey[standardKey] = row.subject_source_version;
		rowList.push({
			standardKey,
			subjectStableId: row.subject_id,
			row: {
				...row,
				subject_id: subjectMade.subjectCurie,
				[rules.subjectLabelColumn]: isText(subjectLabelByStableId[row.subject_id]) ? subjectLabelByStableId[row.subject_id] : '',
				subject_source: subjectMade.expansion,
				[rules.recordIdColumn]: recordMade.recordId,
			},
		});
	}
	// The stored set's own prefixes that are not subject prefixes (edc for the predicates) are carried as declared; a subject
	// prefix keeps the expansion worked out above.
	parsed.headerLineList.forEach((line) => {
		const matched = curieMapLinePattern.exec(line);
		if (matched && standardByStandardKey[matched[1]] === undefined && curieMap[matched[1]] === undefined) {
			curieMap[matched[1]] = JSON.parse(matched[2]);
		}
	});
	const recordIdList = rowList.map(({ row }) => row[rules.recordIdColumn]);
	if (new Set(recordIdList).size !== recordIdList.length) {
		return { error: `${layer.layerKey}: record_id is not unique (${recordIdList.length} rows, ${new Set(recordIdList).size} distinct)` };
	}
	const setText = assembleSetText({
		versionAddress: versionMade.layerVersionAddress,
		version,
		layer,
		curieMap,
		legacyCurieMap,
		headerExtraLineList: rules.carriedCuratedSlotNameList.filter((slotName) => parsed.headerScalarOf(slotName) !== undefined).map((slotName) => `#${slotName}: ${yamlScalar(parsed.headerScalarOf(slotName))}`),
		extensionSlotNameList: rules.setExtensionSlotNameList,
		seeAlsoList: [`${rules.mappingSetIdUrnStart}${version.contentId}`],
		columnList: [...withSubjectLabelColumn(parsed.columnList), rules.recordIdColumn],
		rowList: rowList.map(({ row }) => row),
	});
	return {
		setText,
		rowCount: rowList.length,
		subjectStableIdListByStandardKey: stableIdListByStandardKeyOf(rowList),
		standardNameByStandardKey,
		standardVersionByStandardKey,
	};
};

module.exports = { machineSetTextOf, curatedSetTextOf };

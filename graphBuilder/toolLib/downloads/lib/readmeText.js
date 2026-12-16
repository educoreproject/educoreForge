'use strict';

// The words a person reads in a download: README_DOWNLOAD.md and NOTICE.txt, filled from readmeWording.json.
//
//     sourceReadmeText({ ...facts }, callback)  ->  callback(err, { readmeText })
//     noticeTexts({ notice, agreementEntryPath }, callback)  ->  callback(err, { noticeFileText, noticeReadmeText })
//
// A {name} in the wording that the run does not supply is refused by name, so no reader ever sees a hole in a sentence.

const wording = require('./readmeWording.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const placeholderPattern = /\{([A-Za-z][A-Za-z0-9]*)\}/g;

// Fills every {name}; gives back the names it had no value for.
const fillText = (templateText, valueByName) => {
	const missingNameList = [];
	const text = templateText.replace(placeholderPattern, (whole, valueName) => {
		if (valueByName[valueName] === undefined || valueByName[valueName] === null) {
			missingNameList.push(valueName);
			return whole;
		}
		return String(valueByName[valueName]);
	});
	return { text, missingNameList };
};

const fillLines = (templateLineList, valueByName) => {
	const filledList = templateLineList.map((templateText) => fillText(templateText, valueByName));
	return { lineList: filledList.map(({ text }) => text), missingNameList: filledList.flatMap(({ missingNameList }) => missingNameList) };
};

const quotedList = (nameList) => (nameList.length ? nameList.map((name) => `\`${name}\``).join(wording.listSeparatorText) : wording.noneText);

const facetTitleOf = (facetName) => wording.facetTitleList.find((facetTitle) => facetTitle.facetName === facetName);

const sourceUrlTextOf = ({ sourceUrlRecord, notRecordedText }) => {
	if (sourceUrlRecord.sourceUrl === null) {
		return { text: notRecordedText, missingNameList: [] };
	}
	const pageFill = sourceUrlRecord.sourceUrlPage ? fillText(wording.sourceUrlPageText, sourceUrlRecord) : { text: '', missingNameList: [] };
	const noteFill = sourceUrlRecord.sourceUrlNote ? fillText(wording.sourceUrlNoteText, sourceUrlRecord) : { text: '', missingNameList: [] };
	const recordedFill = fillText(wording.sourceUrlRecordedText, {
		...sourceUrlRecord,
		sourceUrlPageText: pageFill.text,
		sourceUrlNoteText: noteFill.text,
	});
	return { text: recordedFill.text, missingNameList: [...pageFill.missingNameList, ...noteFill.missingNameList, ...recordedFill.missingNameList] };
};

// The excluded files of one snapshot, one line for each reason.
const excludedLinesOf = (excludedPathList) => {
	const pathListByReason = new Map();
	excludedPathList.forEach(({ relativePath, reasonText }) => {
		pathListByReason.set(reasonText, [...(pathListByReason.get(reasonText) || []), relativePath]);
	});
	return [...pathListByReason].map(([reasonText, relativePathList]) =>
		fillText(wording.excludedLineText, { excludedPathText: quotedList(relativePathList), reasonText })
	);
};

const snapshotSectionOf = ({ zipPathPrefix, layerKey, verifiedPathList, companionPathList, excludedPathList }) => {
	const titleFill = fillText(layerKey ? wording.snapshotTitleText.layer : wording.snapshotTitleText.standard, { layerKey });
	const sectionFill = fillLines(wording.snapshotSectionLineList, {
		zipPathPrefix,
		snapshotTitleText: titleFill.text,
		verifiedCount: verifiedPathList.length,
		companionPathText: quotedList(companionPathList),
	});
	const excludedFillList = excludedLinesOf(excludedPathList);
	return {
		lineList: [...sectionFill.lineList, ...excludedFillList.map(({ text }) => text), ''],
		missingNameList: [...titleFill.missingNameList, ...sectionFill.missingNameList, ...excludedFillList.flatMap(({ missingNameList }) => missingNameList)],
	};
};

const sourceReadmeText = (facts, callback) => {
	const { graphName, graphUnavailableReason, comparisonLimitText, snapshotReportList, noticeReadmeText } = facts;
	const sourceUrlFill = sourceUrlTextOf(facts);
	const headerFill = fillLines(wording.headerLineList, {
		...facts,
		readmeHeadingText: facetTitleOf('source').readmeHeadingText,
		sourceUrlLabelText: wording.sourceUrlLabelTextByFacet.source,
		sourceUrlText: sourceUrlFill.text,
	});
	const sectionList = snapshotReportList.map(snapshotSectionOf);
	const comparingFill = graphUnavailableReason
		? fillText(wording.graphWithheldText, { unavailableReason: graphUnavailableReason })
		: fillText(wording.graphOfferedText, { graphName, comparisonRuleText: wording.comparisonRuleText });
	const limitFill = graphUnavailableReason ? { lineList: [], missingNameList: [] } : fillLines(wording.comparisonLimitLineList, { comparisonLimitText });

	const missingNameList = [
		...sourceUrlFill.missingNameList,
		...headerFill.missingNameList,
		...sectionList.flatMap(({ missingNameList }) => missingNameList),
		...comparingFill.missingNameList,
		...limitFill.missingNameList,
	];
	if (missingNameList.length) {
		callback(`${moduleName}: the wording needs ${[...new Set(missingNameList)].join(', ')}, which the run did not give`);
		return;
	}
	const lineList = [
		...headerFill.lineList,
		...wording.sourceWhatThisIsLineList,
		...sectionList.flatMap(({ lineList }) => lineList),
		...wording.comparingHeadingLineList,
		comparingFill.text,
		'',
		...limitFill.lineList,
	];
	callback('', { readmeText: `${lineList.join('\n')}${noticeReadmeText || ''}` });
};

// facts as for sourceReadmeText, and: graphFacetKind, verdict, layerVerdictList [{ layerKey, verdict }],
// rebuiltFileNameList (for rebuiltSource). Every graph download's README says what is in it and what judged it.
const graphReadmeText = (facts, callback) => {
	const { graphFacetKind, verdict, layerVerdictList, rebuiltFileNameList, comparisonLimitText, noticeReadmeText } = facts;
	if (!wording.graphContentTextByKind[graphFacetKind]) {
		callback(`${moduleName}: the wording has no words for a graph of kind '${graphFacetKind}'`);
		return;
	}
	const sourceUrlFill = sourceUrlTextOf(facts);
	const headerFill = fillLines(wording.headerLineList, {
		...facts,
		readmeHeadingText: facetTitleOf('graph').readmeHeadingText,
		sourceUrlLabelText: wording.sourceUrlLabelTextByFacet.graph,
		sourceUrlText: sourceUrlFill.text,
	});
	const whatFill = fillLines(wording.graphWhatThisIsLineList, facts);
	const contentFill = fillText(wording.graphContentTextByKind[graphFacetKind], {
		graphStatementCount: verdict.graphStatementCount,
		rebuiltFileText: quotedList((rebuiltFileNameList || []).map((fileName) => `graph/${fileName}`)),
	});
	const verdictFill = fillText(wording.graphVerdictLineText, verdict);
	const layerFillList = layerVerdictList.map(({ layerKey, verdict: layerVerdict }) => fillText(wording.graphLayerVerdictText, { layerKey, ...layerVerdict }));
	const layerLineFill = layerVerdictList.length
		? fillText(wording.graphLayerLineText, { layerVerdictText: layerFillList.map(({ text }) => text).join(wording.listSeparatorText) })
		: { text: '', missingNameList: [] };
	const limitFill = fillLines(wording.comparisonLimitLineList, { comparisonLimitText });

	const missingNameList = [
		...[sourceUrlFill, headerFill, whatFill, contentFill, verdictFill, layerLineFill, limitFill].flatMap(({ missingNameList }) => missingNameList),
		...layerFillList.flatMap(({ missingNameList }) => missingNameList),
	];
	if (missingNameList.length) {
		callback(`${moduleName}: the wording needs ${[...new Set(missingNameList)].join(', ')}, which the run did not give`);
		return;
	}
	const lineList = [
		...headerFill.lineList,
		...whatFill.lineList,
		'',
		contentFill.text,
		verdictFill.text,
		...(layerLineFill.text ? [layerLineFill.text] : []),
		...wording.graphComparingHeadingLineList,
		wording.comparisonRuleText,
		'',
		...limitFill.lineList,
	];
	callback('', { readmeText: `${lineList.join('\n')}${noticeReadmeText || ''}` });
};

const noticeTexts = ({ notice, agreementEntryPath }, callback) => {
	const agreementFill = agreementEntryPath ? fillText(wording.noticeAgreementLineText, { agreementEntryPath }) : { text: '', missingNameList: [] };
	const agreementReadmeFill = agreementEntryPath ? fillText(wording.noticeAgreementReadmeText, { agreementEntryPath }) : { text: '', missingNameList: [] };
	const fileFill = fillLines(wording.noticeFileLineList, {
		...notice,
		requiredNoticeText: notice.requiredNoticeTextList.join('\n'),
		agreementLineText: agreementFill.text,
	});
	const readmeFill = fillLines(wording.noticeReadmeLineList, { ...notice, agreementReadmeText: agreementReadmeFill.text });
	const missingNameList = [...agreementFill.missingNameList, ...agreementReadmeFill.missingNameList, ...fileFill.missingNameList, ...readmeFill.missingNameList];
	if (missingNameList.length) {
		callback(`${moduleName}: the notice wording needs ${[...new Set(missingNameList)].join(', ')}, which the rules did not give`);
		return;
	}
	callback('', { noticeFileText: fileFill.lineList.join('\n'), noticeReadmeText: readmeFill.lineList.join('\n') });
};

module.exports = { sourceReadmeText, graphReadmeText, noticeTexts, facetTitleOf, fillText };

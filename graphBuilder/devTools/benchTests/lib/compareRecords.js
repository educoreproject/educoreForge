'use strict';

// Compares a graph's records about itself with those of another graph, saved in a JSON file: a list of
// { ls: labels, p: properties }. Where both graphs have a record, all its values are compared, but for the
// fields that count or place something in one graph. Of a record only one has, the labels and the kind of
// each field are compared with the other graph's records of its label.

const fs = require('fs');

const graphRecordCypher = `MATCH (n:GraphMeta) RETURN labels(n) AS labels, properties(n) AS properties`;

// these differ from graph to graph
const ownFieldNamesByLabel = {
	GraphProvenance: 'all',
	ManifestRecipe: 'all',
	BuildAttestation: 'all',
	UsagePattern: ['emitTimeRowCount', 'finishTimeRowCount'],
	RecipeBlock: ['position', 'purpose', 'producedByRecipeName'],
	SchemaView: [],
	StandardDefinition: [],
};

const kindOf = (value) => (Array.isArray(value) ? 'list' : typeof value);
const labelOf = (labels) => Object.keys(ownFieldNamesByLabel).find((oneLabel) => labels.includes(oneLabel));
const nameOf = ({ labels, properties }) => properties.stableId || labelOf(labels);

const compareOne = ({ ours, theirs, label }) => {
	const ownFieldNames = ownFieldNamesByLabel[label];
	if (ownFieldNames === 'all') {
		return [];
	}
	const fieldNameList = [...new Set([...Object.keys(ours), ...Object.keys(theirs)])].filter((oneName) => !ownFieldNames.includes(oneName));
	return fieldNameList
		.filter((oneName) => JSON.stringify(ours[oneName]) !== JSON.stringify(theirs[oneName]))
		.map((oneName) => `${oneName}: ${JSON.stringify(ours[oneName])} and not ${JSON.stringify(theirs[oneName])}`);
};

// gives each label its count, how many both graphs have, and what differs
const compareRecords = ({ graphHandle, savedFilePath }, callback) => {
	graphHandle.runQuery({ cypher: graphRecordCypher, readOnly: true }, (err, result) => {
		if (err) {
			callback(err);
			return;
		}
		const savedList = JSON.parse(fs.readFileSync(savedFilePath, 'utf8')).metaNodes.map(({ ls, p }) => ({ labels: ls, properties: p }));
		const savedByName = new Map(savedList.map((oneRecord) => [nameOf(oneRecord), oneRecord]));

		const resultByLabel = {};
		Object.keys(ownFieldNamesByLabel).forEach((label) => {
			const ourList = result.rowList.filter(({ labels }) => labels.includes(label));
			const theirList = savedList.filter(({ labels }) => labels.includes(label));
			const kindByField = {};
			theirList.forEach(({ properties }) => Object.entries(properties).forEach(([oneName, value]) => (kindByField[oneName] = kindOf(value))));
			const labelTexts = new Set(theirList.map(({ labels }) => [...labels].sort().join()));

			const differenceList = ourList.flatMap((ours) => {
				const theirs = savedByName.get(nameOf(ours));
				const wrongKindList = Object.entries(ours.properties)
					.filter(([oneName, value]) => kindByField[oneName] !== kindOf(value))
					.map(([oneName, value]) => `${oneName} is of kind ${kindOf(value)} and not ${kindByField[oneName]}`);
				const wrongLabelList = labelTexts.has([...ours.labels].sort().join()) ? [] : [`labels ${ours.labels}`];
				const wrongValueList = theirs ? compareOne({ ours: ours.properties, theirs: theirs.properties, label }) : [];
				return [...wrongLabelList, ...wrongKindList, ...wrongValueList].map((text) => `${nameOf(ours)}: ${text}`);
			});
			const ourFieldNames = new Set(ourList.flatMap(({ properties }) => Object.keys(properties)));
			resultByLabel[label] = {
				count: ourList.length,
				inBothCount: ourList.filter((ours) => savedByName.has(nameOf(ours))).length,
				fieldsOnlyInSaved: Object.keys(kindByField).filter((oneName) => !ourFieldNames.has(oneName)),
				differenceCount: differenceList.length,
				differenceList: differenceList.slice(0, 25),
			};
		});
		callback('', resultByLabel);
	});
};

module.exports = { compareRecords };

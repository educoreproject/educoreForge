'use strict';

// Finds the one row of commandTable.json that a request fits, and makes the command from it.
// What fits no row is refused by the name of what is wrong.

const { commandList, valueTypeByName } = require('../../commandTable.json');
const { explainUnknownSwitch, explainUnknownValue } = require('./explainUnknownName');

// --------------------------------------------------
// THE VALUES
// A value comes as a list, and a list inside it may be one text with commas.

const oneText = (textList) => (textList.length === 1 ? textList[0] : undefined);

const valueReaders = {
	list: (textList) => {
		const memberList = textList.flatMap((text) => text.split(',')).map((text) => text.trim()).filter(Boolean);
		return memberList.length > 0 ? memberList : undefined;
	},
	text: oneText,
	dollars: (textList) => {
		const text = oneText(textList);
		return /^\d+(\.\d+)?$/.test(text) ? Number(text) : undefined;
	},
};

const valueNeedByType = { list: 'one or more, with commas between', text: 'one value', dollars: 'a number of dollars' };

const readValue = ({ valueName, given }) => {
	const valueType = valueTypeByName[valueName];
	const textList = (Array.isArray(given) ? given : []).map(String).filter(Boolean);
	const value = valueReaders[valueType](textList);
	return value === undefined
		? { err: `--${valueName} needs ${valueNeedByType[valueType]}` }
		: { err: '', value };
};

// --------------------------------------------------
// THE ROWS

const knownNames = {
	switchNameList: [
		...new Set(commandList.flatMap(({ knownBySwitch, allowedSwitchList }) => [knownBySwitch, ...allowedSwitchList])),
	].filter(Boolean),
	valueNameList: Object.keys(valueTypeByName),
};

const listUnknownNames = ({ switchNameList, valueNameList }) => [
	...switchNameList
		.filter((name) => !knownNames.switchNameList.includes(name))
		.map((name) => explainUnknownSwitch({ name, ...knownNames })),
	...valueNameList
		.filter((name) => !knownNames.valueNameList.includes(name))
		.map((name) => explainUnknownValue({ name, ...knownNames })),
];

const isKnownBy = ({ row, switchNameList, fileList }) =>
	row.knownBySwitch === null ? fileList.length > 0 : switchNameList.includes(row.knownBySwitch);

const listMisfits = ({ row, switchNameList, valueNameList, fileList }) => {
	const { knownBySwitch, neededValueList, allowedValueList, allowedSwitchList } = row;
	const rowText = knownBySwitch ? `-${knownBySwitch}` : 'a recipe';
	const mostFiles = knownBySwitch ? 0 : 1;
	return [
		...neededValueList
			.filter((name) => !valueNameList.includes(name))
			.map((name) => `${rowText} needs --${name}`),
		...valueNameList
			.filter((name) => ![...neededValueList, ...allowedValueList].includes(name))
			.map((name) => `--${name} doesn't go with ${rowText}`),
		...switchNameList
			.filter((name) => ![knownBySwitch, ...allowedSwitchList].includes(name))
			.map((name) => `-${name} doesn't go with ${rowText}`),
		...fileList.slice(mostFiles).map((filePath) => `${filePath} doesn't go with ${rowText}`),
	];
};

// --------------------------------------------------
// THE COMMAND

const makeCommand = ({ row, switchNameList, values, fileList }) => {
	const valueList = Object.keys(values).map((valueName) => ({
		valueName,
		...readValue({ valueName, given: values[valueName] }),
	}));
	const faultList = valueList.map(({ err }) => err).filter(Boolean);
	if (faultList.length > 0) {
		return { err: faultList.join('; ') };
	}
	return {
		err: '',
		command: {
			commandName: row.commandName,
			toolNameList: row.toolNameList,
			spendLimit: 0,
			...(fileList.length > 0 && { recipePath: fileList[0] }),
			...Object.fromEntries(row.allowedSwitchList.map((name) => [name, switchNameList.includes(name)])),
			...Object.fromEntries(valueList.map(({ valueName, value }) => [valueName, value])),
		},
	};
};

// fitCommand({ switches, values, fileList }) -> { err, command }
const fitCommand = ({ switches, values, fileList }) => {
	if (switches.help) {
		return { err: '', command: { commandName: 'help' } };
	}
	const switchNameList = Object.keys(switches).filter((name) => switches[name]);
	const valueNameList = Object.keys(values);

	const unknownList = listUnknownNames({ switchNameList, valueNameList });
	if (unknownList.length > 0) {
		return { err: unknownList.join('; ') };
	}

	const rowList = commandList
		.filter((row) => isKnownBy({ row, switchNameList, fileList }))
		.map((row) => ({ row, misfitList: listMisfits({ row, switchNameList, valueNameList, fileList }) }));
	if (rowList.length === 0) {
		return { err: 'neither a recipe nor a command was given' };
	}

	const fitting = rowList.find(({ misfitList }) => misfitList.length === 0);
	return fitting
		? makeCommand({ row: fitting.row, switchNameList, values, fileList })
		: { err: rowList[0].misfitList.join('; ') };
};

module.exports = { fitCommand, knownNames };

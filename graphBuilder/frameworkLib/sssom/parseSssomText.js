'use strict';

// An SSSOM/TSV text, read: its '#' header lines, its columns and its rows, and each header scalar by name. Every header
// scalar is a quoted YAML scalar, mapping_set_id an address, and the four required columns present; otherwise { error }.

const scalarLinePattern = /^#\s*(- )?[A-Za-z_][A-Za-z0-9_]*: .+$/;
const scalarStartPattern = /^#\s*(- )?[A-Za-z_][A-Za-z0-9_]*: /;
const requiredColumnList = ['subject_id', 'predicate_id', 'object_id', 'mapping_justification'];

const quotedTextOf = (valueText) => {
	try {
		const parsed = JSON.parse(valueText);
		return typeof parsed === 'string' ? { text: parsed } : { error: 'not text' };
	} catch (parseError) {
		return { error: parseError.message };
	}
};

const parseSssomText = (setText) => {
	if (typeof setText !== 'string' || setText.length === 0) {
		return { error: 'the set is empty' };
	}
	const lineList = setText.split('\n');
	const headerLineList = lineList.filter((line) => line.startsWith('#'));
	const bodyLineList = lineList.filter((line) => !line.startsWith('#') && line.length > 0);
	if (bodyLineList.length === 0) {
		return { error: 'the set has no column line' };
	}
	const unquotedLine = headerLineList.filter((line) => scalarLinePattern.test(line)).find((line) => quotedTextOf(line.replace(scalarStartPattern, '')).error);
	if (unquotedLine !== undefined) {
		return { error: `a header scalar is not a quoted YAML scalar: ${unquotedLine.slice(0, 120)}` };
	}
	const headerScalarOf = (slotName) => {
		const line = headerLineList.find((headerLine) => headerLine.startsWith(`#${slotName}: `));
		return line === undefined ? undefined : quotedTextOf(line.slice(slotName.length + 3)).text;
	};
	const mappingSetId = headerScalarOf('mapping_set_id');
	if (mappingSetId === undefined || !/^[A-Za-z][A-Za-z0-9+.-]*:.+/.test(mappingSetId) || /^[0-9a-f]{64}$/.test(mappingSetId)) {
		return { error: `mapping_set_id ${JSON.stringify(mappingSetId)} is not an address` };
	}
	const columnList = bodyLineList[0].split('\t');
	const missingColumn = requiredColumnList.find((column) => !columnList.includes(column));
	if (missingColumn !== undefined) {
		return { error: `the column ${missingColumn} is missing` };
	}
	const cellListList = bodyLineList.slice(1).map((line) => line.split('\t'));
	const wrongWidth = cellListList.find((cellList) => cellList.length !== columnList.length);
	if (wrongWidth !== undefined) {
		return { error: `a row has ${wrongWidth.length} cells; the column line has ${columnList.length}` };
	}
	const rowList = cellListList.map((cellList) => Object.fromEntries(columnList.map((column, index) => [column, cellList[index]])));
	return { headerLineList, columnList, rowList, headerScalarOf };
};

module.exports = { parseSssomText };

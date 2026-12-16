'use strict';

// Questions about the bytes of a vector: float32 numbers, the low byte first.

const bytesPerNumber = 4;

// The bytes are copied because Float32Array needs them to begin at a multiple of four. Every machine
// that Node runs on today keeps the low byte first.
const readNumbers = ({ vectorBuffer }) => {
	const numberCount = Math.floor(vectorBuffer.length / bytesPerNumber);
	return new Float32Array(Uint8Array.from(vectorBuffer.subarray(0, numberCount * bytesPerNumber)).buffer);
};

// Each gives a sentence, or an empty text when nothing is wrong.

const findLengthFault = ({ vectorBuffer, dimensionCount }) =>
	vectorBuffer.length === dimensionCount * bytesPerNumber
		? ''
		: `It has ${vectorBuffer.length} bytes, and ${dimensionCount} numbers take ${dimensionCount * bytesPerNumber}.`;

const findNumberFault = ({ vectorBuffer }) => {
	const wrongIndex = readNumbers({ vectorBuffer }).findIndex((number) => !Number.isFinite(number));
	return wrongIndex === -1 ? '' : `Number ${wrongIndex + 1} is not finite.`;
};

module.exports = { readNumbers, findLengthFault, findNumberFault };

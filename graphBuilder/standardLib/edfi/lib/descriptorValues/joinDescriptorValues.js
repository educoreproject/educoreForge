'use strict';

// Joins the values of all files by descriptor: joinDescriptorValues({ parsedFileList }) gives
// { fault, codeValueListByDescriptorName }.
//
// The teacher preparation model adds values to descriptors of the core model, and repeats some. A
// value that is the same in both is kept once, from the first. Two that differ are a fault.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction = ({ moduleName } = {}) => {
	const comparedFieldNameList = ['shortDescription', 'description', 'namespace'];

	const joinDescriptorValues = ({ parsedFileList }) => {
		const entryByCodeValueByDescriptorName = new Map();

		for (const { sourceInputName, sourceFileRelativePath, parsedFile } of parsedFileList) {
			const { descriptorName, codeValueList } = parsedFile;
			if (!entryByCodeValueByDescriptorName.has(descriptorName)) {
				entryByCodeValueByDescriptorName.set(descriptorName, new Map());
			}
			const entryByCodeValue = entryByCodeValueByDescriptorName.get(descriptorName);

			for (const codeValue of codeValueList) {
				const earlier = entryByCodeValue.get(codeValue.codeValue);
				if (!earlier) {
					entryByCodeValue.set(codeValue.codeValue, { ...codeValue, sourceInputName, sourceFileRelativePath });
				} else if (comparedFieldNameList.some((fieldName) => earlier[fieldName] !== codeValue[fieldName])) {
					return {
						fault: `${moduleName}: ${descriptorName} has the value ${codeValue.codeValue} twice, and differently, in ${earlier.sourceFileRelativePath} and ${sourceFileRelativePath}`,
					};
				}
			}
		}

		return {
			fault: '',
			codeValueListByDescriptorName: Object.fromEntries(
				[...entryByCodeValueByDescriptorName].map(([descriptorName, entryByCodeValue]) => [
					descriptorName,
					[...entryByCodeValue.values()],
				]),
			),
		};
	};

	return { joinDescriptorValues };
};

module.exports = moduleFunction({ moduleName });

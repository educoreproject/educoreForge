'use strict';

// The small shapes that clauses are made of: a keyword with something after it, a name with a
// namespace before it, a list.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction = ({ moduleName } = {}) => {
	const afterOptional = (keyword, readFields) => (tokenReader) => tokenReader.take(keyword) ? readFields(tokenReader) : {};

	const afterRequired = (keyword, readFields) => (tokenReader) => {
		tokenReader.expect(keyword);
		return readFields(tokenReader);
	};

	const asText = (fieldName) => (tokenReader) => ({ [fieldName]: tokenReader.expect('TEXT').text });
	const asId = (fieldName) => (tokenReader) => ({ [fieldName]: tokenReader.expect('ID').text });
	const asCount = (fieldName) => (tokenReader) => ({ [fieldName]: Number(tokenReader.expect('UNSIGNED_INT').text) });
	const asFlag = (fieldName) => () => ({ [fieldName]: true });

	const readNamespacedName = (tokenReader) => {
		const firstName = tokenReader.expect('ID').text;
		return tokenReader.take('PERIOD')
			? { namespaceName: firstName, localName: tokenReader.expect('ID').text }
			: { localName: firstName };
	};

	// readOne gives undefined when the next token doesn't start another one.
	const readList = ({ tokenReader, readOne }) => {
		const foundList = [];
		let found = readOne(tokenReader);
		while (found !== undefined) {
			foundList.push(found);
			found = readOne(tokenReader);
		}
		return foundList;
	};

	const readFilledList = ({ tokenReader, readOne, itemName }) => {
		const foundList = readList({ tokenReader, readOne });
		if (foundList.length === 0) {
			tokenReader.noteFault(`expected at least one ${itemName}`);
		}
		return foundList;
	};

	return { afterOptional, afterRequired, asText, asId, asCount, asFlag, readNamespacedName, readList, readFilledList };
};

module.exports = moduleFunction({ moduleName });

'use strict';

// XML text as a tree that keeps everything the file says: attributes, text and comments as they are
// written, and the line each tag ends on. It knows nothing of XML Schema.

const sax = require('sax');

const parseXmlTree = ({ xmlText }) => {
	const parser = sax.parser(true);
	const openNodeList = [];
	const commentBeforeRootList = [];
	const commentAfterRootList = [];
	let root;
	let err = '';

	// sax throws on its next write unless the error is cleared. The first one says what is wrong.
	parser.onerror = (parseError) => {
		err = err || `line ${parser.line + 1}: ${parseError.message.split('\n')[0]}`;
		parser.error = null;
	};

	parser.onopentag = ({ name, attributes }) => {
		const node = { tag: name, attributes, children: [], commentList: [], text: '', line: parser.line + 1 };
		const parentNode = openNodeList.at(-1);
		if (parentNode) {
			parentNode.children.push(node);
		} else {
			root = root || node;
		}
		openNodeList.push(node);
	};

	parser.onclosetag = () => {
		openNodeList.pop();
	};

	const addText = (text) => {
		const openNode = openNodeList.at(-1);
		if (openNode) {
			openNode.text += text;
		}
	};
	parser.ontext = addText;
	parser.oncdata = addText;

	parser.oncomment = (text) => {
		const openNode = openNodeList.at(-1);
		if (openNode) {
			openNode.commentList.push({ beforeChildIndex: openNode.children.length, text });
			return;
		}
		(root ? commentAfterRootList : commentBeforeRootList).push(text);
	};

	parser.write(xmlText).close();

	return { err: err || (root ? '' : 'no element in it'), root, commentBeforeRootList, commentAfterRootList };
};

module.exports = { parseXmlTree };

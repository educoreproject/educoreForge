'use strict';

// A schema file as the reader describes it, from text typed in a test. The prefix 'xs' is bound, and
// the default namespace is the file's own.

const { parseXmlTree } = require('../../../../readers/lib/parseXmlTree');
const { findUnknownConstructs } = require('../reader/findUnknownConstructs');
const { describeSchema } = require('../reader/describeSchema');

const schemaFileFrom = ({ fileName, namespace, definitionText, extraAttributeText = '', beforeText = '', afterText = '' }) => {
	const xmlText = `${beforeText}<xs:schema xmlns="${namespace}" xmlns:xs="http://www.w3.org/2001/XMLSchema"
		targetNamespace="${namespace}" ${extraAttributeText}>${definitionText}</xs:schema>${afterText}`;
	const tree = parseXmlTree({ xmlText });
	const faultList = [tree.err, ...(tree.err ? [] : findUnknownConstructs(tree)), describeSchema(tree).err].filter((fault) => fault);
	if (faultList.length) {
		throw new Error(`the test's own schema is wrong: ${faultList.join('\n')}`);
	}
	return { fileName, xmlText, sha256: `sha of ${fileName}`, ...describeSchema(tree).schema };
};

module.exports = { schemaFileFrom };

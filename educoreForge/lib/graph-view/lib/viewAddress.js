'use strict';

// viewAddress.js — every address in the view, by the class's address rule in the view rule (graph-view, Phase 5). PURE and
// synchronous: every function RETURNS { iri } or { error }, never throws. One encoding in the system: a view-only template's
// parts are encoded by the address scheme's own segment rule (edcUri.encodeSegment), which is what 0.4's
// edc:viewAddressEncoding "segmentEncoding" names.
//
//   makeViewAddress({ viewRule }) → { error } | {
//     addressOfClass({ classIri, partValueByName })   viewTemplate (partValueByName holds every template part) or
//                                                     mintStored (partValueByName.storedText) or storedIri (.storedText)
//     elementAddressOf({ classIri, partValueByName })  mintParts: partValueByName by the scheme's part names
//     judgmentAddressOf({ classIri, inputIriByName })  {sha256}: the inputs' IRIs, in the order the rule lists them, joined by
//                                                     one line feed, SHA-256 over the UTF-8 bytes, lower-case hex
//   }
// Element addresses come from edcUri.mint only, never assertionIdentity.nodeIriFor (work order finding 4: for CEDS that
// returns CEDS's own IRI unchanged).

const crypto = require('crypto');
const path = require('path');
const edcUri = require(path.join(__dirname, '..', '..', 'edc-uri', 'edcUri'));

// the encodings a template may name, as data: today only the scheme's segment rule
const ENCODER_BY_NAME = Object.freeze({
	segmentEncoding: (text) => {
		const encoded = edcUri.encodeSegment(text);
		return encoded.error ? { error: encoded.error } : { segmentText: encoded.segmentText };
	},
});

const TEMPLATE_PART_PATTERN = /\{([A-Za-z][A-Za-z0-9]*)\}/g;

// the single part a scheme kind's template carries (agent/judge/{judgeIdentity} → judgeIdentity), read from the scheme
const singlePartNameOfKind = (addressKind) => {
	const kindRow = edcUri.URI_SCHEME.kindList.find((oneKind) => oneKind.kind === addressKind);
	if (kindRow === undefined) {
		return { error: `viewAddress REFUSED: address kind ${JSON.stringify(addressKind)} is not in the address scheme` };
	}
	const partNameList = [...kindRow.template.matchAll(TEMPLATE_PART_PATTERN)].map((oneMatch) => oneMatch[1]);
	return partNameList.length === 1 ? { partName: partNameList[0] } : { error: `viewAddress REFUSED: address kind ${addressKind} has ${partNameList.length} parts (${kindRow.template}); a stored value mints only a one-part kind` };
};

const isNonEmptyString = (candidate) => typeof candidate === 'string' && candidate.length > 0;

const makeViewAddress = ({ viewRule } = {}) => {
	if (!viewRule || typeof viewRule.rowOf !== 'function') {
		return { error: 'viewAddress REFUSED: viewRule is required' };
	}
	const addressRuleOf = (classIri) => {
		const row = viewRule.rowOf(classIri);
		return row && row.address ? row.address : undefined;
	};

	const templateAddressOf = ({ classIri, addressRule, partValueByName }) => {
		const encoder = ENCODER_BY_NAME[addressRule.encoding];
		if (encoder === undefined) {
			return { error: `viewAddress REFUSED: ${viewRule.curieOf(classIri)} names encoding ${JSON.stringify(addressRule.encoding)}, which this module does not have` };
		}
		let failure;
		const iri = addressRule.template.replace(TEMPLATE_PART_PATTERN, (wholeMatch, partName) => {
			if (failure !== undefined) {
				return wholeMatch;
			}
			const partValue = partValueByName[partName];
			if (!isNonEmptyString(partValue)) {
				failure = `viewAddress REFUSED: ${viewRule.curieOf(classIri)} part ${partName} is absent (${JSON.stringify(partValue)}); no part is ever defaulted`;
				return wholeMatch;
			}
			const encoded = encoder(partValue);
			if (encoded.error) {
				failure = `viewAddress: ${viewRule.curieOf(classIri)} part ${partName} ${JSON.stringify(partValue)}: ${encoded.error}`;
				return wholeMatch;
			}
			return encoded.segmentText;
		});
		return failure === undefined ? { iri } : { error: failure };
	};

	const addressOfClass = ({ classIri, partValueByName = {} } = {}) => {
		const addressRule = addressRuleOf(classIri);
		if (addressRule === undefined) {
			return { error: `viewAddress REFUSED: ${viewRule.curieOf(classIri)} has no address rule in the view rule` };
		}
		if (addressRule.addressRule === 'viewTemplate') {
			return templateAddressOf({ classIri, addressRule, partValueByName });
		}
		if (addressRule.addressRule === 'storedIri') {
			const storedText = partValueByName.storedText;
			if (!isNonEmptyString(storedText)) {
				return { error: `viewAddress REFUSED: a stored ${addressRule.addressKind} IRI is absent` };
			}
			const parsed = edcUri.parse(storedText);
			if (parsed.error || parsed.kind !== addressRule.addressKind) {
				return { error: `viewAddress REFUSED: ${JSON.stringify(storedText)} does not parse as address kind '${addressRule.addressKind}' (${parsed.error || `it is '${parsed.kind}'`})` };
			}
			return { iri: storedText };
		}
		if (addressRule.addressRule === 'mintStored') {
			const part = singlePartNameOfKind(addressRule.addressKind);
			if (part.error) {
				return part;
			}
			const minted = edcUri.mint({ kind: addressRule.addressKind, [part.partName]: partValueByName.storedText });
			return minted.error ? { error: `viewAddress: ${addressRule.addressKind} ${JSON.stringify(partValueByName.storedText)}: ${minted.error}` } : { iri: minted.uri };
		}
		return { error: `viewAddress REFUSED: ${viewRule.curieOf(classIri)}'s address rule ${addressRule.addressRule} is not made by addressOfClass` };
	};

	const elementAddressOf = ({ classIri, partValueByName = {} } = {}) => {
		const addressRule = addressRuleOf(classIri);
		if (addressRule === undefined || addressRule.addressRule !== 'mintParts') {
			return { error: `viewAddress REFUSED: ${viewRule.curieOf(classIri)} is not minted from parts` };
		}
		const mintPartByName = { kind: addressRule.addressKind };
		addressRule.partSourceList.forEach((onePart) => {
			mintPartByName[onePart.partName] = partValueByName[onePart.partName];
		});
		const minted = edcUri.mint(mintPartByName);
		return minted.error ? { error: `viewAddress: element ${JSON.stringify(partValueByName.elementStableId)} of ${partValueByName.standardName} ${partValueByName.standardVersion}: ${minted.error}` } : { iri: minted.uri };
	};

	const judgmentAddressOf = ({ classIri, inputIriByName = {} } = {}) => {
		const addressRule = addressRuleOf(classIri);
		if (addressRule === undefined || !Array.isArray(addressRule.hashInputList)) {
			return { error: `viewAddress REFUSED: ${viewRule.curieOf(classIri)} has no hashed address` };
		}
		const strayName = Object.keys(inputIriByName).find((inputName) => !addressRule.hashInputList.some((oneInput) => oneInput.inputName === inputName));
		if (strayName !== undefined) {
			return { error: `viewAddress REFUSED: ${viewRule.curieOf(classIri)}'s address hashes no input '${strayName}' (it hashes ${addressRule.hashInputList.map((oneInput) => oneInput.inputName).join(', ')})` };
		}
		const inputIriList = addressRule.hashInputList.map((oneInput) => inputIriByName[oneInput.inputName]);
		if (!inputIriList.every(isNonEmptyString)) {
			return { error: `viewAddress REFUSED: ${viewRule.curieOf(classIri)} needs ${addressRule.hashInputList.map((oneInput) => oneInput.inputName).join(', ')}; got ${JSON.stringify(inputIriByName)}` };
		}
		const hashText = crypto.createHash('sha256').update(inputIriList.join('\n'), 'utf8').digest('hex');
		return templateAddressOf({ classIri, addressRule, partValueByName: { [addressRule.partNameList[0]]: hashText } });
	};

	return { addressOfClass, elementAddressOf, judgmentAddressOf };
};

module.exports = { makeViewAddress };

'use strict';

// ontologyReaderDouble — the @interface ontologyReader of stubResolver.js, over one stated ontology with two versions, for the resolver tests. The real reader
// is the website's (educore server/lib/edc-resolver/ontologyLibrary.js), which reads the published Turtle. `dme`, 0.4 and the two terms are real names, so the
// rows of uriKindTable.js are also true over HTTP.

const fileOf = (fileName, termCount) => ({ fileName, sha256: 'a'.repeat(64), byteCount: 10, termCount });
const editionOf = (ontologyVersion) => ({
	ontologyName: 'dme',
	ontologyVersion,
	currentVersion: '0.4',
	versionList: ['0.3', '0.4'],
	title: 'toy ontology',
	description: 'a double',
	standardName: 'EDUcoreDmeOntology',
	ontologyFile: fileOf(`toy-${ontologyVersion}.ttl`, 2),
	shapesFile: fileOf(`toyShapes-${ontologyVersion}.ttl`, 1),
});
const EDITION_BY_VERSION = Object.freeze({ 0.3: editionOf('0.3'), 0.4: editionOf('0.4') });
const termOf = ({ fileRole, fileName, label, definition, comment }) => ({ ontologyName: 'dme', ontologyVersion: '0.4', standardName: 'EDUcoreDmeOntology', fileRole, fileName, label, definition, comment });
const TERM_BY_NAME = Object.freeze({
	Meaning: termOf({ fileRole: 'ontology', fileName: 'toy-0.4.ttl', label: 'Meaning', definition: 'what a card means', comment: null }),
	MeaningShape: termOf({ fileRole: 'shapes', fileName: 'toyShapes-0.4.ttl', label: null, definition: null, comment: null }),
});

const ontologyReaderDouble = Object.freeze({
	ontologyEditionFor: ({ ontologyName, ontologyVersion }, callback) => callback('', ontologyName === 'dme' && EDITION_BY_VERSION[ontologyVersion === undefined ? '0.4' : ontologyVersion] ? EDITION_BY_VERSION[ontologyVersion === undefined ? '0.4' : ontologyVersion] : null),
	ontologyTermFor: ({ ontologyTermName }, callback) => callback('', Object.prototype.hasOwnProperty.call(TERM_BY_NAME, ontologyTermName) ? TERM_BY_NAME[ontologyTermName] : null),
});

module.exports = { ontologyReaderDouble };

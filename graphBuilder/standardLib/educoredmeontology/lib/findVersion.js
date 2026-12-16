'use strict';

// The version the ontology gives itself: the last part of its owl:versionIRI, 0.4 in https://w3id.org/EDUcore/ontologies/dme/0.4

const rdfIris = require('./rdfIris.json');

const findVersion = ({ fileList, versionFileName }) => {
	const { statementList } = fileList.find(({ sourceFileName }) => sourceFileName === versionFileName);
	const versionIriList = statementList
		.filter(({ predicateIri }) => predicateIri === rdfIris.versionIri)
		.map(({ objectTerm }) => objectTerm.iri);
	return versionIriList.length === 1
		? { err: '', version: versionIriList[0].split('/').pop() }
		: { err: `${versionFileName} has ${versionIriList.length} version IRIs, not one` };
};

module.exports = findVersion;

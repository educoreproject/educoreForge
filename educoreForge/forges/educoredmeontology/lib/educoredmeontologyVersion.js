'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// educoredmeontologyVersion.js — the version rules of the EDUcoreDmeOntology forge (educoreOntologyForge Phase 3; README_identityRules.md).
//
//   snapshotVersionOf          PURE. The version is the last '/'-segment of the owl:versionIRI the ontology file's header states
//                              (0.1 from <…/EDUcore/ontology/0.1>, 0.4 from <…/EDUcore/ontologies/dme/0.4>). The header is found by its
//                              rdf:type owl:Ontology, never by its address: no address is held here. Each file has exactly one header and
//                              states exactly one owl:versionInfo on it; the files AGREE when those strings are equal, and a snapshot
//                              whose files disagree is refused. A file that also states owl:versionIRI must give the same version.
//   snapshotCollisionProblemOf I/O. Work order 4.2: a snapshot whose checksums differ from another snapshot that states the SAME version
//                              is refused, so one version can never name two texts. Every sibling snapshot directory is read; one
//                              that cannot be read or versioned is refused by name, never passed over.
// Neither throws: each returns its answer or { problemText }.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const VERSION_SEGMENT_SEPARATOR = '/';

const headerSubjectIriListOf = ({ tripleList, sourceProfile }) => tripleList
	.filter((oneTriple) => oneTriple.predicateIri === sourceProfile.rdfTypePredicateIri && oneTriple.objectTerm.termKind === 'iri' && oneTriple.objectTerm.iri === sourceProfile.documentHeaderTypeIri && oneTriple.subjectTerm.termKind === 'iri')
	.map((oneTriple) => oneTriple.subjectTerm.iri);

const headerObjectListOf = ({ tripleList, headerSubjectIri, predicateIri }) => tripleList
	.filter((oneTriple) => oneTriple.subjectTerm.termKind === 'iri' && oneTriple.subjectTerm.iri === headerSubjectIri && oneTriple.predicateIri === predicateIri)
	.map((oneTriple) => oneTriple.objectTerm);

// snapshotVersionOf({ fileReadingList: [{ sourceFileName, tripleList }], sourceProfile }) → { version, versionInfo } | { problemText }
const snapshotVersionOf = ({ fileReadingList, sourceProfile }) => {
	const versionInfoByFileName = {};
	const versionByFileName = {};
	for (let fileIndex = 0; fileIndex < fileReadingList.length; fileIndex++) {
		const { sourceFileName, tripleList } = fileReadingList[fileIndex];
		const headerSubjectIriList = headerSubjectIriListOf({ tripleList, sourceProfile });
		if (headerSubjectIriList.length !== 1) {
			return { problemText: `${sourceFileName} has ${headerSubjectIriList.length} <${sourceProfile.documentHeaderTypeIri}> header(s) ${JSON.stringify(headerSubjectIriList)}; each file has exactly one` };
		}
		const versionInfoList = headerObjectListOf({ tripleList, headerSubjectIri: headerSubjectIriList[0], predicateIri: sourceProfile.versionInfoPredicateIri });
		if (versionInfoList.length !== 1 || versionInfoList[0].termKind !== 'literal') {
			return { problemText: `${sourceFileName}'s header states ${versionInfoList.length} owl:versionInfo literal(s); each file states exactly one, so the two files can be compared` };
		}
		versionInfoByFileName[sourceFileName] = versionInfoList[0].lexicalForm;
		const versionIriList = headerObjectListOf({ tripleList, headerSubjectIri: headerSubjectIriList[0], predicateIri: sourceProfile.versionIriPredicateIri });
		if (versionIriList.length > 1 || (versionIriList.length === 1 && versionIriList[0].termKind !== 'iri')) {
			return { problemText: `${sourceFileName}'s header states ${versionIriList.length} owl:versionIRI object(s) ${JSON.stringify(versionIriList)}; at most one IRI` };
		}
		if (versionIriList.length === 1) {
			const lastSegment = versionIriList[0].iri.split(VERSION_SEGMENT_SEPARATOR).pop();
			if (lastSegment === '') {
				return { problemText: `${sourceFileName}'s owl:versionIRI <${versionIriList[0].iri}> ends in '/': it names no version` };
			}
			versionByFileName[sourceFileName] = lastSegment;
		}
	}
	const version = versionByFileName[sourceProfile.versionIriFileName];
	if (version === undefined) {
		return { problemText: `${sourceProfile.versionIriFileName} states no owl:versionIRI on its header: the standard's version is read from it and is never assumed` };
	}
	const disagreeingFileName = Object.keys(versionByFileName).find((fileName) => versionByFileName[fileName] !== version);
	if (disagreeingFileName !== undefined) {
		return { problemText: `${disagreeingFileName}'s owl:versionIRI gives version '${versionByFileName[disagreeingFileName]}', where ${sourceProfile.versionIriFileName}'s gives '${version}': one snapshot is one version` };
	}
	const versionInfoTextList = Array.from(new Set(Object.values(versionInfoByFileName)));
	if (versionInfoTextList.length !== 1) {
		return { problemText: `the files disagree on owl:versionInfo (${Object.keys(versionInfoByFileName).map((fileName) => `${fileName} ${JSON.stringify(versionInfoByFileName[fileName])}`).join('; ')}): a snapshot whose two files disagree is refused` };
	}
	return { version, versionInfo: versionInfoTextList[0] };
};

const sha256Of = (filePath) => crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');

// snapshotCollisionProblemOf({ snapshotDirPath, version, sourceProfile, readSnapshotFiles }) → problem text, or ''
//   readSnapshotFiles({ snapshotDirPath }) → { fileReadingList } | { problemText }: the SAME reading the loader gave this snapshot
const snapshotCollisionProblemOf = ({ snapshotDirPath, version, sourceProfile, readSnapshotFiles }) => {
	const containerDirPath = path.dirname(snapshotDirPath);
	const ownSnapshotName = path.basename(snapshotDirPath);
	const siblingNameList = fs.readdirSync(containerDirPath)
		.filter((oneName) => oneName !== ownSnapshotName && fs.statSync(path.join(containerDirPath, oneName)).isDirectory())
		.sort();
	for (let siblingIndex = 0; siblingIndex < siblingNameList.length; siblingIndex++) {
		const siblingDirPath = path.join(containerDirPath, siblingNameList[siblingIndex]);
		const siblingReading = readSnapshotFiles({ snapshotDirPath: siblingDirPath });
		if (siblingReading.problemText !== undefined) {
			return `snapshot ${siblingNameList[siblingIndex]} beside ${ownSnapshotName} cannot be read (${siblingReading.problemText}), so whether it states version '${version}' with another text cannot be ruled out`;
		}
		const siblingVersion = snapshotVersionOf({ fileReadingList: siblingReading.fileReadingList, sourceProfile });
		if (siblingVersion.problemText !== undefined) {
			return `snapshot ${siblingNameList[siblingIndex]} beside ${ownSnapshotName} states no readable version (${siblingVersion.problemText}), so a collision cannot be ruled out`;
		}
		if (siblingVersion.version !== version) {
			continue;
		}
		const differingFileName = sourceProfile.sourceFileNameList.find((fileName) => sha256Of(path.join(siblingDirPath, fileName)) !== sha256Of(path.join(snapshotDirPath, fileName)));
		if (differingFileName !== undefined) {
			return `snapshot ${ownSnapshotName} states version '${version}', as snapshot ${siblingNameList[siblingIndex]} does, but its ${differingFileName} differs (sha256 ${sha256Of(path.join(snapshotDirPath, differingFileName))} against ${sha256Of(path.join(siblingDirPath, differingFileName))}): a changed text carries a new version label (work order 4.2)`;
		}
	}
	return '';
};

module.exports = { snapshotVersionOf, snapshotCollisionProblemOf, moduleName };

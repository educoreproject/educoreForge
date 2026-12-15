'use strict';

// hropenskillsHooks.js — the H2/H3 hook set for the HR Open Skills Proficiency API forge bundle: the shared OpenAPI kit
// hooks (lib/openapi-forge/openapiHooks.js) over this bundle's own openapi profile, with ONE bundle-local override.
//
// THE VERSION OVERRIDE (TQ 2026-11-17: "Use 0.9"). The document's info.version reads "1.0", but the HR Open working group names this
// release 0.9, and info.version was not bumped in the working repository. By default the framework stamps the self-described version
// (spec §3.2: the source wins). Here describeSource reports NO self-described version, so the stamp comes from the snapshot's
// standardSourceLocation publishedVersion (0.9) with versionSource 'provenance-file' — the stamp says honestly where the version came
// from. The disagreement is still logged, by this hook, on every forge. Remove this override when upstream info.version says 0.9 (a new
// snapshot) or when the working group publishes 1.0.

const path = require('path');
const openapiProfile = require('./hropenskillsOpenapiProfile.json');

module.exports = () => {
	const kitHooks = require(path.join(__dirname, '..', '..', '..', 'lib', 'openapi-forge', 'openapiHooks'))({ openapiProfile });
	const describeSource = (args) => {
		const described = kitHooks.describeSource(args);
		const xLog = process.global && process.global.xLog;
		if (xLog && described.selfDescribedVersion) {
			xLog.status(`[hropenskillsHooks] info.version '${described.selfDescribedVersion}' is NOT used as the version: the working group names this release in standardSourceLocation publishedVersion (bundle-local override, see hropenskillsHooks.js)`);
		}
		return { ...described, selfDescribedVersion: null };
	};
	return { ...kitHooks, describeSource };
};

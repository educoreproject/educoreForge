-- The tables of the working database, as they are in the real one. The tests make new files with them.
CREATE TABLE blocks (
	refId        TEXT PRIMARY KEY,
	kind         TEXT NOT NULL,
	subject TEXT,
	version      TEXT,
	requires     TEXT,
	text         BLOB NOT NULL,
	producedBy   TEXT,
	createdAt    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
	);
CREATE TABLE manifests (
	refId                 TEXT PRIMARY KEY,
	name                  TEXT,
	description           TEXT,
	recipeName            TEXT,
	recipeHash            TEXT,
	recipeFileName        TEXT,
	basedOnManifestRefId  TEXT,
	createdAt             TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
	FOREIGN KEY (basedOnManifestRefId) REFERENCES manifests(refId)
	);
CREATE TABLE manifestBlocks (
	manifestRefId    TEXT NOT NULL,
	schemaBlockRefId TEXT NOT NULL,
	position         INTEGER,
	description      TEXT, producedByRecipeName TEXT,
	PRIMARY KEY (manifestRefId, schemaBlockRefId),
	FOREIGN KEY (manifestRefId)    REFERENCES manifests(refId),
	FOREIGN KEY (schemaBlockRefId) REFERENCES blocks(refId)
	);
CREATE TABLE vectors (
	vectorId     TEXT PRIMARY KEY,
	modelVersion TEXT NOT NULL,
	dims         INTEGER NOT NULL,
	dtype        TEXT NOT NULL,
	inputText    TEXT NOT NULL,
	vector       BLOB NOT NULL,
	vectorHash   TEXT NOT NULL
	);
CREATE TABLE decisionBlocks (
	seq               INTEGER PRIMARY KEY AUTOINCREMENT,
	decisionBlockHash TEXT NOT NULL,
	pairKey           TEXT NOT NULL,
	frozenText        BLOB NOT NULL,
	createdAt         TIMESTAMP DEFAULT CURRENT_TIMESTAMP
	);
CREATE UNIQUE INDEX decisionBlocksHashUnique ON decisionBlocks(decisionBlockHash);
CREATE TABLE judgmentCacheEntries (
	seq             INTEGER PRIMARY KEY AUTOINCREMENT,
	promptHash      TEXT NOT NULL,
	model           TEXT NOT NULL,
	rendererVersion TEXT NOT NULL,
	judgmentJson    TEXT NOT NULL,
	generation      TEXT,
	createdAt       TIMESTAMP DEFAULT CURRENT_TIMESTAMP
	);
CREATE UNIQUE INDEX judgmentCacheKeyUnique
	 ON judgmentCacheEntries(promptHash, model, rendererVersion);
CREATE TABLE judgmentFillingSpend (
	promptHash               TEXT NOT NULL,
	model                    TEXT NOT NULL,
	rendererVersion          TEXT NOT NULL,
	fillingSpendCallListJson TEXT NOT NULL,
	UNIQUE (promptHash, model, rendererVersion)
	);
CREATE TABLE vectorCacheEntries (
	seq                   INTEGER PRIMARY KEY AUTOINCREMENT,
	embeddingModelVersion TEXT NOT NULL,
	embeddingDims         INTEGER NOT NULL,
	textHash              TEXT NOT NULL,
	vectorBase64          TEXT NOT NULL,
	sourceText            TEXT NOT NULL,
	createdAt             TIMESTAMP DEFAULT CURRENT_TIMESTAMP
	);
CREATE UNIQUE INDEX vectorCacheKeyUnique
	 ON vectorCacheEntries(embeddingModelVersion, embeddingDims, textHash);

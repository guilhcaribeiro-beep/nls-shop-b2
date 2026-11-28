// Modules

const Path = require('path');
const Fs = require('fs');

// Settings

const DataDir = Path.join(__dirname, '..', 'data');
const DbFiles = ['nls.sqlite', 'nls.sqlite-wal', 'nls.sqlite-shm'];

// Core

for (const file of DbFiles) {
  const target = Path.join(DataDir, file);
  if (Fs.existsSync(target)) Fs.unlinkSync(target);
}

require('../db');
console.log('Banco recriado com os dados de demonstração.');

'use strict';
const fs = require('fs');
const path = require('path');
const { PDFParse } = require('pdf-parse');

const pdfName = process.argv[2] || 'Template.pdf';
const pdfPath = path.isAbsolute(pdfName) ? pdfName : path.join(__dirname, pdfName);
const buf = fs.readFileSync(pdfPath);

async function extract() {
  const inst = new PDFParse({ data: buf, verbosity: 0 });
  await inst.load();
  const result = await inst.getText();
  const text = result.text || result;
  return text;
}

extract().then(text => {
  process.stdout.write(text);
}).catch(e => {
  process.stderr.write('ERROR: ' + e.message + '\n' + e.stack + '\n');
  process.exit(1);
});


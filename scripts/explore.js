//simple script to explore the data 
import { readFileSync } from "node:fs";


const dataPath = new URL("../data/findings.json", import.meta.url);
const data = JSON.parse(readFileSync(dataPath, "utf8"));
const findings = data.findings;


console.log("== 1. Totals ==");
console.log(` the file says: ${data._meta.count}  records counted: ${findings.length}`);
console.log(` fields of the first record: ${Object.keys(findings[0]).join(",")}`);

console.log("\n");
console.log("== 2. Notes ==");
let notesMissing = 0;
let notesNull = 0;
for  (const record of findings) {
  if (!("notes" in record)) {
    notesMissing += 1;
  } else if (record.notes === null) {
    notesNull += 1;
  }
}

console.log(`  no notes field at all: ${notesMissing}`);
console.log(` notes is null: ${notesNull}`);


console.log("\n");
console.log("== 3. caseId ==");
let caseText = 0;
let caseList = 0;
let caseNull = 0;
let caseOther = 0;
for (const record of findings) {
  if (typeof record.caseId === "string") {
    caseText += 1;
  } else if (Array.isArray(record.caseId)) {
    caseList += 1;
  } else if (record.caseId === null) {
    caseNull += 1;
  } else {
    caseOther += 1;
  }
}
console.log(` text: ${caseText}`);
console.log(` a list: ${caseList}`);
console.log(` null: ${caseNull}`);
console.log(` something else: ${caseOther}`);


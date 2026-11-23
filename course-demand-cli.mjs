import fs from 'node:fs';
import {parseCourses,estimateDemand,demandCSV} from './src/course-demand.mjs';
const [input,parameters,output]=process.argv.slice(2);
if(!input||!parameters||!output){console.error('Usage: node course-demand-cli.mjs courses.csv options.json output-prefix');process.exit(1);}
const report=estimateDemand(parseCourses(fs.readFileSync(input,'utf8')),JSON.parse(fs.readFileSync(parameters,'utf8')));
fs.writeFileSync(output+'.csv',demandCSV(report));fs.writeFileSync(output+'.json',JSON.stringify(report,null,2));
console.log(JSON.stringify({coverage:report.coverage,expectedTrips:report.totals,warnings:report.warnings},null,2));

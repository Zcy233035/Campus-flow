import {build} from 'esbuild';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
const result=await build({entryPoints:['src/main.js'],bundle:true,write:false,minify:true,format:'iife',target:'es2022',legalComments:'eof'});
const html=(await readFile('src/index.html','utf8')).replace('/*STYLE*/',await readFile('src/style.css','utf8')).replace('/*BUNDLE*/',()=>result.outputFiles[0].text.replaceAll('</script','<\\/script'));
await mkdir('dist',{recursive:true});await writeFile('dist/Campus-Flow-Lab.html',html);console.log(`Built offline simulator: ${(html.length/1024).toFixed(0)} KB`);

import fs from 'node:fs';
import zlib from 'node:zlib';
for (const [n,f] of [['Ostrich','examples/Ostrich-Table/Ostrich-Table.obj'],['stool1','examples/stool1/stool1.obj'],['table_basic','examples/table_basic/table_basic.obj']]) {
  const t=fs.readFileSync(f,'utf8'); const lines=t.split('\n');
  const V=[];const groups={};let g='_';
  for(const l of lines){const p=l.trim().split(/\s+/);
    if(p[0]==='v')V.push(p.slice(1,4).map(Number));
    else if(p[0]==='g'||p[0]==='o'){g=p.slice(1).join(' ');groups[g]??=[];}
    else if(p[0]==='f'){const ix=p.slice(1).map(s=>{let i=parseInt(s);return i<0?V.length+i:i-1});groups[g]??=[];for(let k=1;k<ix.length-1;k++)groups[g].push(ix[0],ix[k],ix[k+1]);}}
  // indexed form
  const idx={v:V.map(v=>v.map(x=>+x.toFixed(2))),g:groups};
  const js='window.OTT_MODEL='+JSON.stringify(idx)+';';
  // expanded triangle coords
  const tri={};for(const k in groups){const a=[];for(const i of groups[k])a.push(...V[i].map(x=>+x.toFixed(2)));tri[k]=a;}
  const js2='window.OTT_MODEL='+JSON.stringify(tri)+';';
  const raw='window.OTT_OBJ='+JSON.stringify(t)+';';
  const gz=s=>zlib.gzipSync(s).length;
  console.log(n,'verts',V.length,'tris',Object.values(groups).reduce((a,b)=>a+b.length/3,0),
   '| obj',t.length,'gz',gz(t),'| rawJS',raw.length,'gz',gz(raw),'| indexed',js.length,'gz',gz(js),'| expanded',js2.length,'gz',gz(js2));
}

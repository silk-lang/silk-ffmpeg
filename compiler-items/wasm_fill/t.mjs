import fs from 'fs'; const {exports:x}=new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync(process.argv[2])),{}); const p=x.memory.grow(2)*65536
for (const f of ['fill','stores','copy']) { let b=1e9; for (let r=0;r<30;r++){const t=performance.now(); x[f](p,100000); b=Math.min(b,performance.now()-t)} console.log(f,(b*10).toFixed(1),'ns per 128 bytes') }

self.postMessage({ready:true})
self.onmessage = ({data}) => {
  try {
    const unit=parse(data,'main.tyl')
    if (unit.uses.length) throw Error('Install packages with the local CLI.')
    const functions=analyze(new Map([['',unit]]))
    const entry=functions.find(f=>f.key==='main')
    if (!entry || entry.params.length) throw Error('Define main() with no parameters.')
    if (functions.some(f=>f.effects.size)) throw Error('Use the CLI for network calls.')
    const bytes=wasm(functions)
    const W=new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports
    let output=''
    const R=makeRuntime(value=>{
      const line=typeof value==='object'?JSON.stringify(value):String(value)
      if (output.length+line.length>12000) throw Error('Output exceeds the playground limit.')
      output+=line+'\n'
    })
    // Only compiler-generated functions and JSON-encoded literals enter the factory.
    const code=functions.map(f=> f.kernel?
      'const '+fn(f)+'=R.kernel(W,'+quote(f.key)+','+quote(f.params.map(p=>p.type).join(''))+');':hostFunction(f))
    const run=Function('R','W','"use strict";\n'+code.join('\n')+'\nreturn '+fn(entry)+'();')
    const value=run(R,W)
    if(!output && value!==undefined) R.print(value)
    self.postMessage({output:output.trimEnd()||'(no output)',bytes:functions.some(f=>f.kernel)?bytes.length:0})
  } catch(e) {
    const loc=e.info
    self.postMessage({error:loc?loc.code+' · '+loc.line+':'+loc.column+'\n'+loc.message:e.message})
  }
}

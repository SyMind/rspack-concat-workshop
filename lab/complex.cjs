// Node 22.22.3 / Rspack 030694d74c3
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const vm = require('node:vm')
const assert = require('node:assert/strict')
const core = require(process.env.RSPACK_CORE || '@rspack/core')
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'concat-three-'))
const entry = { a:'./A.js', b:'./B.js', t:'./T.js' }
const files = {
 A: "import { left } from './L'\nconst { right } = require('./R')\nconsole.log(left(), right())",
 L: "import { next } from './C'\nexport function left() { return next() }",
 R: "import { next } from './C'\nimport { y } from './Y'\nexport function right() { return next() + y(2) }",
 B: "const { next } = require('./C')\nconst { inc } = require('./E')\nconsole.log(next(), inc())",
 T: "import { z } from './Z'\nconsole.log(z(2))",
 C: "import { read } from './D'\nexport function next() { return read() }",
 D: "import { inc } from './E'\nexport function read() { return inc() }",
 E: "import { x } from './X'\nlet n = 0\nexport function inc() { return ++n + x(2) }",
 X: "import { y } from './Y'\nexport function x(k) { return k ? 'X' + y(k-1) : 'X' }",
 Y: "import { z } from './Z'\nexport function y(k) { return k ? 'Y' + z(k-1) : 'Y' }",
 Z: "import { x } from './X'\nexport function z(k) { return k ? 'Z' + x(k-1) : 'Z' }"
}
const cases=[
 ['fork',files,entry,false],
 ['join',{...files,A:files.A.replace("const { right } = require('./R')","import { right } from './R'")},entry,false],
 ['single',files,entry,true]
]
const captureGraphs=process.argv.includes('--graphs')
const graphs={}
const name=m=>path.basename(m.nameForCondition(),'.js')
async function build([id,src,entry,single],on){
 const context=path.join(dir,id)
 fs.mkdirSync(context,{recursive:true})
 for(const [k,js] of Object.entries(src)) fs.writeFileSync(path.join(context,k+'.js'),js)
 const output=path.join(context,on?'on':'off')
 const groups={}
 const compiler=core.rspack({mode:'production',context,entry,devtool:false,cache:false,
  output:{path:output,filename:'[name].js',uniqueName:'demo'},
  optimization:{runtimeChunk:single?'single':false,splitChunks:false,concatenateModules:on,minimize:false},
  plugins:[{apply(c){c.hooks.afterCompile.tap('Inspect',comp=>{
    for(const key of Object.keys(entry)){
      const chunk=comp.namedChunks.get(key)
      groups[key]=[...comp.chunkGraph.getChunkModulesIterable(chunk)].map(m=>{
        if(!(m instanceof core.ConcatenatedModule))return name(m)
        const r=name(m.rootModule)
        return [r,...m.modules.map(name).filter(x=>x!==r).sort()].join('')
      }).sort()
    }
    if (captureGraphs && id === 'fork') {
      // Show original modules as well as the concatenated factories.
      const label = m => m instanceof core.ConcatenatedModule
        ? name(m.rootModule) + '*' : name(m)
      const modules = new Set(comp.modules)
      for (const m of modules) {
        if (m instanceof core.ConcatenatedModule)
          for (const child of m.modules) modules.add(child)
      }
      const edges = new Map()
      for (const m of modules) {
        if (!m.nameForCondition()) continue
        const outgoing = [...comp.moduleGraph.getOutgoingConnections(m)]
        const targets = outgoing.filter(edge => edge.module).map(edge => label(edge.module))
        edges.set(label(m), [...new Set(targets)].sort())
      }
      graphs[on ? 'after' : 'before'] = {
        outgoing: Object.fromEntries([...edges].sort(([a], [b]) => a.localeCompare(b, 'en'))),
        groups
      }
    }
  })}}]})
 await new Promise((resolve,reject)=>compiler.run((e,s)=>compiler.close(err=>{
  if(e||err)reject(e||err)
  else if(s.hasErrors())reject(new Error(s.toString({all:false,errors:true})))
  else resolve()
 })))
 const logs=[]
 const sandbox=vm.createContext({console:{log:(...args)=>logs.push(args.join(' '))}})
 sandbox.self=sandbox
 sandbox.window=sandbox
 for(const file of [...(single?['runtime']:[]),...Object.keys(entry)])
   vm.runInContext(fs.readFileSync(path.join(output,file+'.js'),'utf8'),sandbox)
 return {groups,logs}
}
;(async()=>{
 const out={}
 for (const item of cases){
  const id=item[0]
  console.error('CASE',id)
  const before=await build(item,false),after=await build(item,true)
  assert.deepEqual(before.logs,after.logs,id)
  out[id]=after
  if(fs.existsSync(path.join(__dirname,'complex.json'))) assert.deepEqual(after,require('./complex.json')[id],id)
 }
 if (captureGraphs && fs.existsSync(path.join(__dirname,'graphs.json')))
   assert.deepEqual(graphs,require('./graphs.json'))
 console.log(JSON.stringify(captureGraphs ? graphs : out,null,2))
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(dir,{recursive:true,force:true}))

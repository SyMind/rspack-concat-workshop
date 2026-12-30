// Node.js 22+ / @rspack/core built from web-infra-dev/rspack@030694d74c3
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const vm = require('node:vm')
const assert = require('node:assert/strict')
const core = require(process.env.RSPACK_CORE || '@rspack/core')
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'concat-talk-'))
const files = {
 A: "import { next } from './C'; console.log(next(), next());",
 B: "const { next } = require('./C'); console.log(next());",
 C: "import { inc } from './D'; export function next(){ return inc() }",
 D: "let n = 0; export function inc(){ return ++n }"
}
const two = {a:'./A.js', b:'./B.js'}
const diamond = {
 A:"import {left} from './L'; import {right} from './R'; console.log(left(), right());",
 L:"import {inc} from './D'; export function left(){ return inc() }",
 R:"import {inc} from './D'; export function right(){ return inc() }",
 D:files.D
}
const chain = {...files, A:"const {next} = require('./C'); console.log(next());",
 B:"const {next} = require('./C'); const {inc} = require('./E'); console.log(next(),inc());",
 D:"import {inc as bump} from './E'; export function inc(){return bump()}",
 E:files.D}
const cycle = {
 A:"import {x} from './X'; const {read} = require('./R'); console.log(x(3),read(3));",
 R:"import {y} from './Y'; export function read(n){return y(n)}",
 X:"import {y} from './Y'; export function x(n){return n ? 'X'+y(n-1) : 'X'}",
 Y:"import {z} from './Z'; export function y(n){return n ? 'Y'+z(n-1) : 'Y'}",
 Z:"import {x} from './X'; export function z(n){return n ? 'Z'+x(n-1) : 'Z'}"
}
const one={a:'./A.js'}
const cases=[
 ['mixed', files, two, false],
 ['both-import', {...files,B:"import { next } from './C'; console.log(next());"}, two, false],
 ['one-runtime', files, two, true],
 ['diamond',diamond,one,false],
 ['cut',{...diamond,A:"import {left} from './L'; const {right} = require('./R'); console.log(left(),right());"},one,false],
 ['public',chain,two,false],
 ['private',{...chain,A:files.A},two,false],
 ['cycle',cycle,one,false],
 ['cycle-joined',{...cycle,A:"import {x} from './X'; import {read} from './R'; console.log(x(3),read(3));"},one,false],
 ['cycle-single',{...cycle,A:"import {y} from './Y'; const {read} = require('./R'); console.log(y(3),read(2));"},one,false]
]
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
  if(fs.existsSync(path.join(__dirname,'expected.json'))) assert.deepEqual(after,require('./expected.json')[id],id)
 }
 console.log(JSON.stringify(out,null,2))
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(dir,{recursive:true,force:true}))

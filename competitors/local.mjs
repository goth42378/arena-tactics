// Explicit entries only, one fresh process per entrant per game.
import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {resolve,basename} from 'node:path'
import {statSync} from 'node:fs'
import {randomInt} from 'node:crypto'
import {channel,match} from './judge.mjs'
const [count,...files]=process.argv.slice(2)
const games=Number(count)
if(!Number.isSafeInteger(games)||games<1||!files.length||files.length>8)
  throw Error('Usage: local.mjs GAMES path/to/entry.mjs [other/entry.mjs ...]')
for(const f of files){
  if(basename(f)!=='entry.mjs'||!statSync(f).isFile())throw Error('Expected an explicit entry.mjs file')
}
const worker=fileURLToPath(new URL('worker.mjs',import.meta.url))
const stats=new Map()
for(let i=0;i<games;i++){
  const peers=files.map(f=>channel(spawn(process.execPath,[...process.execArgv,worker,resolve(f)],{stdio:['pipe','pipe','inherit']})))
  try {
    const {ranking,rejected}=await match(peers,randomInt(1,2**32),i)
    ranking.forEach((id,k)=>{
      const s=stats.get(id)??{rankSum:0,wins:0,top4:0,rejected:null}
      s.rankSum+=k+1
      s.wins+=Number(k===0)
      s.top4+=Number(k<4)
      const guest=Number(id.replace(/^guest/,''))-1
      if(Number.isInteger(guest))s.rejected=(s.rejected??0)+rejected[guest]
      stats.set(id,s)
    })
  } finally {peers.forEach(peer=>peer.close())}
}
console.table(Array.from(stats,([id,{rankSum,...s}])=>({id,avgRank:rankSum/games,...s})).sort((a,b)=>a.avgRank-b.avgRank))

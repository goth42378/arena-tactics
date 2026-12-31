// Explicit entries only, one fresh process per entrant per game.
import {spawn} from 'node:child_process'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {resolve,basename} from 'node:path'
import {statSync} from 'node:fs'
import {randomInt} from 'node:crypto'
import {checkBot} from './contract.mjs'
import {channel,match} from './judge.mjs'

const [count,...files]=process.argv.slice(2)
const games=Number(count)
if(!Number.isSafeInteger(games)||games<1||!files.length||files.length>8)
  throw Error('Usage: local.mjs GAMES path/to/entry.mjs [other/entry.mjs ...]')

// Every entrant must declare a real strategy name in meta.name (validated by checkBot).
const entrantNames=[]
for(const f of files){
  if(basename(f)!=='entry.mjs'||!statSync(f).isFile())throw Error('Expected an explicit entry.mjs file')
  const mod=await import(pathToFileURL(resolve(f)).href)
  const bot=mod.default
  checkBot(bot)
  entrantNames.push(bot.meta.name.trim())
}

const DUP_TAGS=['甲','乙','丙','丁','戊','己','庚','辛']
const nameCounts=new Map()
for(const n of entrantNames)nameCounts.set(n,(nameCounts.get(n)??0)+1)
const seenNames=new Map()
const peerLabels=entrantNames.map(n=>{
  if((nameCounts.get(n)??0)<=1)return n
  const idx=seenNames.get(n)??0
  seenNames.set(n,idx+1)
  return `${n}·${DUP_TAGS[idx]??(idx+1)}`
})
const peerIndexByLabel=new Map(peerLabels.map((lbl,idx)=>[lbl,idx]))

const worker=fileURLToPath(new URL('worker.mjs',import.meta.url))
const stats=new Map()
for(let i=0;i<games;i++){
  const peers=files.map(f=>channel(spawn(process.execPath,[...process.execArgv,worker,resolve(f)],{stdio:['pipe','pipe','inherit']})))
  try {
    const {ranking,rejected}=await match(peers,randomInt(1,2**32),i,randomInt(1,2**32),entrantNames)
    ranking.forEach((name,k)=>{
      const s=stats.get(name)??{rankSum:0,wins:0,top4:0,rejected:null}
      s.rankSum+=k+1
      s.wins+=Number(k===0)
      s.top4+=Number(k<4)
      const peerIdx=peerIndexByLabel.get(name)
      if(peerIdx!==undefined)s.rejected=(s.rejected??0)+rejected[peerIdx]
      stats.set(name,s)
    })
  } finally {peers.forEach(peer=>peer.close())}
}
console.table(Array.from(stats,([name,{rankSum,...s}])=>({name,avgRank:rankSum/games,...s})).sort((a,b)=>a.avgRank-b.avgRank))

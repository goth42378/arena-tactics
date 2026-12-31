import {viewV1,cleanAction,validateAugmentReply,validateAuctionBidReply} from './contract.mjs'
// Trusted referee. Never load entrants here. Only vetted built-in bots run in-process.
import {randomInt} from 'node:crypto'
import {spawn} from 'node:child_process'
import {pathToFileURL} from 'node:url'
import {MatchEngine} from '../packages/game-core/src/index.ts'
import {SeededRng,deriveSeed} from '../packages/shared/src/index.ts'
import {SEVEN_AI_OPPONENTS} from '../packages/bots/src/index.ts'
import {executeBotPlanning,executeBotAuctionBid,executeBotAugment} from '../packages/ai-sdk/src/index.ts'

export function channel(child) {
  let pending, dead=false
  function fail(){
    dead=true
    pending?.reject(Error('Entrant disconnected, timed out or sent invalid data'))
    pending=null
  }
  child.on('error',fail).on('exit',fail)
  child.stdin.on('error',fail)
  child.stdout.on('error',fail).on('data',chunk=>{
    if(!pending || (pending.size+=chunk.length)>8192) return fail()
    pending.parts.push(chunk)
    if(!chunk.includes(10)) return
    try {
      const line=Buffer.concat(pending.parts)
      if(line.indexOf(10)!==line.length-1) return fail()
      const value=JSON.parse(line.toString())
      pending.resolve(value)
      pending=null
    } catch { fail() }
  })
  return {
    async ask(data){
      if(dead || pending) throw Error('Channel unavailable')
      const timer=setTimeout(fail,10000)
      try {
        return await new Promise((resolve,reject)=>{
          pending={resolve,reject,parts:[],size:0}
          child.stdin.write(JSON.stringify(data)+'\n')
        })
      } finally {clearTimeout(timer)}
    },
    close(){child.stdin.destroy();child.kill()}
  }
}

async function turn(engine,id,peer,random){
  let obs=viewV1(engine.getObservation(id))
  const apply=a=>engine.applyAction(id,a).ok
  let left=obs.planningActionsLeft, rejected=0, msg=await peer.ask({obs,left,random})
  if(obs.phase==='augment_select'){
    const act=validateAugmentReply(obs,msg)
    if(!act || !apply(act))throw Error('Invalid augment')
  } else if(obs.phase==='auction'){
    const act=validateAuctionBidReply(obs,id,msg)
    if(!act || !apply(act))throw Error('Invalid bid')
  } else {
    while(msg.done!==true){
      if(!left)throw Error('Action limit exceeded')
      const a=cleanAction(msg.action)
      const ok=!!a && apply(a)
      if(!ok)rejected++
      msg=await peer.ask({obs:viewV1(engine.getObservation(id)),ok,left:--left})
    }
    apply({type:'SET_READY',ready:true})
  }
  return rejected
}

const DUP_TAGS=['甲','乙','丙','丁','戊','己','庚','辛']

function buildUniqueLabels(names){
  const counts=new Map()
  for(const n of names)counts.set(n,(counts.get(n)??0)+1)
  const seen=new Map()
  return names.map(n=>{
    if((counts.get(n)??0)<=1)return n
    const idx=seen.get(n)??0
    seen.set(n,idx+1)
    return `${n}·${DUP_TAGS[idx]??(idx+1)}`
  })
}

export async function match(peers,seed,index=0,agentSeed=randomInt(1,2**32),names){
  if(!peers.length||peers.length>8)throw Error('Use 1–8 entrants')
  if(names && names.length!==peers.length)throw Error('names length must match peers length')
  const useNamed=Array.isArray(names)
  const peerLabels=useNamed?buildUniqueLabels(names.map(n=>String(n).trim())):peers.map((_,i)=>'guest'+(i+1))
  const lineup=[...peers.map((peer,i)=>({peer,label:peerLabels[i],displayName:peerLabels[i],botId:useNamed?peerLabels[i]:'guest'+(i+1)})),
    ...SEVEN_AI_OPPONENTS.slice(0,8-peers.length).map(bot=>({bot,label:useNamed?bot.meta.name:bot.meta.id,displayName:bot.meta.name,botId:bot.meta.id}))]
  const seats=lineup.map((_,i)=>lineup[(i+index)%8])
  const e=new MatchEngine({matchId:'private',seed,recordCombatEvents:false,
    players:seats.map((s,i)=>({playerId:'p'+i,name:s.displayName,isHuman:false,botId:s.botId}))})
  const rejected=peers.map(()=>0)
  for(let phase=0;!e.isFinished();phase++){
    if(phase>=140)throw Error('Match guard')
    for(const p of e.turnOrder()){
      const s=seats[p.seatIndex], id=p.playerId
      if(e.phase==='augment_select'&&!p.pendingAugmentChoices)continue
      if(!['planning','auction','augment_select'].includes(e.phase))continue
      const rnd=deriveSeed(agentSeed,'agent',e.roundIndex,p.seatIndex,e.phase)
      if(s.peer) rejected[peers.indexOf(s.peer)]+=await turn(e,id,s.peer,rnd)
      else {
        const fn={planning:executeBotPlanning,auction:executeBotAuctionBid,augment_select:executeBotAugment}[e.phase]
        fn(e,id,s.bot,new SeededRng(rnd))
      }
    }
    if(e.phase==='auction')e.resolveAuctionPhase()
    else if(e.phase==='augment_select')e.resolveAugmentPhase()
    else e.resolveCombatPhase()
  }
  if(!e.pool.verifyConservation(e.players).ok)throw Error('Pool mismatch')
  return {ranking:e.players.slice().sort((a,b)=>a.placement-b.placement).map(p=>seats[p.seatIndex].label),rejected}
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const hosts=process.argv.slice(2)
  if(!hosts.length||hosts.length>8||hosts.some(h=>!/^arena-[a-z0-9-]+$/.test(h)))
    throw Error('Provide 1–8 trusted SSH aliases with arena- prefix')
  const peers=hosts.map(h=>channel(spawn('ssh',['-T','-a','-x','-o','BatchMode=yes',
    '-o','StrictHostKeyChecking=yes','-o','ClearAllForwardings=yes',h,'arena-worker'],
    {stdio:['pipe','pipe','ignore']})))
  try {
    console.log(JSON.stringify(await match(peers,randomInt(1,2**32),randomInt(8))))
  } finally {peers.forEach(p=>p.close())}
}

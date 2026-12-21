import {viewV1} from './contract.mjs'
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

// Rebuild typed actions. Never echo arbitrary entrant fields into the engine.
const schema={
  BUY_SHOP:'slotIndex',REFRESH_SHOP:'',TOGGLE_LOCK_SHOP:'',BUY_XP:'',
  SELL_UNIT:'instanceId',MOVE_TO_BOARD:'instanceId row col',MOVE_TO_BENCH:'instanceId benchSlot',
  SWAP_UNITS:'instanceIdA instanceIdB',EQUIP_ITEM:'itemIndex targetInstanceId',
  COMBINE_ITEMS:'itemIndexA itemIndexB',USE_CONSUMABLE:'itemIndex targetInstanceId',
  SET_CONSTRUCT:'constructType row col',REDEEM_MERCHANT:'tier choiceId'
}
function clean(a){
  if(typeof a?.type!=='string'||!Object.hasOwn(schema,a.type))return null
  const out={type:a.type}
  for(const k of schema[a.type].split(' ').filter(Boolean)){
    const v=a[k]
    if(v===undefined && ['benchSlot','choiceId'].includes(k))continue
    if(k==='constructType'){
      if(!['heavy_bastion','auto_turret','energy_nexus'].includes(v))return null
    } else if(/id/i.test(k)){
      if(typeof v!=='string'||v.length>160)return null
    } else if(!Number.isSafeInteger(v)||v<0||v>1000)return null
    out[k]=v
  }
  return out
}

async function turn(engine,id,peer,random){
  let obs=viewV1(engine.getObservation(id))
  const apply=a=>engine.applyAction(id,a).ok
  let left=48, rejected=0, msg=await peer.ask({obs,left,random})
  if(obs.phase==='augment_select'){
    if(!obs.self.pendingAugmentChoices.includes(msg.augmentId) ||
      !apply({type:'CHOOSE_AUGMENT',augmentId:msg.augmentId}))throw Error('Invalid augment')
  } else if(obs.phase==='auction'){
    const {lotIndex,amount}=msg
    if(!(lotIndex===null||Number.isSafeInteger(lotIndex)&&lotIndex>=0&&lotIndex<obs.auctionLots.length)
      || !Number.isSafeInteger(amount)||amount<0||amount>obs.self.gold+(obs.auctionVouchers?.[id]??0)
      || !apply({type:'SUBMIT_AUCTION_BID',lotIndex,amount}))throw Error('Invalid bid')
  } else {
    while(msg.done!==true){
      if(!left)throw Error('Action limit exceeded')
      const a=clean(msg.action)
      const ok=!!a && apply(a)
      if(!ok)rejected++
      msg=await peer.ask({obs:viewV1(engine.getObservation(id)),ok,left:--left})
    }
    apply({type:'SET_READY',ready:true})
  }
  return rejected
}

export async function match(peers,seed,index=0,agentSeed=randomInt(1,2**32)){
  if(!peers.length||peers.length>8)throw Error('Use 1–8 entrants')
  const lineup=[...peers.map((peer,i)=>({peer,label:'guest'+(i+1)})),
    ...SEVEN_AI_OPPONENTS.slice(0,8-peers.length).map(bot=>({bot,label:bot.meta.id}))]
  const seats=lineup.map((_,i)=>lineup[(i+index)%8])
  const e=new MatchEngine({matchId:'private',seed,recordCombatEvents:false,
    players:seats.map((s,i)=>({playerId:'p'+i,name:s.label,isHuman:false,botId:s.label}))})
  const order=new SeededRng(deriveSeed(seed,'order'))
  const rejected=peers.map(()=>0)
  for(let phase=0;!e.isFinished();phase++){
    if(phase>=140)throw Error('Match guard')
    for(const p of order.shuffle(e.getAlivePlayers())){
      const s=seats[p.seatIndex], id=p.playerId
      if(e.phase==='augment_select'&&!p.pendingAugmentChoices)continue
      if(!['planning','auction','augment_select'].includes(e.phase))continue
      const rnd=deriveSeed(agentSeed,phase,s.label)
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

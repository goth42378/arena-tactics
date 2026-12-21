import {checkBot} from './contract.mjs'
// Run in the entrant's own private environment. stdin/stdout are reserved for the referee.
import {readSync, writeSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {SeededRng} from '../packages/shared/src/index.ts'

function read() {
  const chunks = []
  let size = 0
  for (;;) {
    const buf = Buffer.allocUnsafe(16384)
    const n = readSync(0, buf, 0, buf.length, null)
    if (!n) process.exit(0)
    size += n
    if (size > 2097152) throw Error('Observation too large')
    chunks.push(buf.subarray(0,n))
    // Strict request/reply: the judge never pipelines messages.
    if (buf[n-1] === 10) return JSON.parse(Buffer.concat(chunks).toString())
  }
}
function send(x) {
  const buf = Buffer.from(JSON.stringify(x)+'\n')
  for (let n=0;n<buf.length;) n+=writeSync(1,buf,n,buf.length-n)
}
export async function serve(bot) {
  checkBot(bot)
  for (;;) {
    let msg=read()
    const obs=msg.obs
    const rng=new SeededRng(msg.random)
    if (obs.phase==='augment_select') {
      send({augmentId:bot.chooseAugment(obs,rng)})
    } else if (obs.phase==='auction') {
      send(bot.chooseAuctionBid(obs,rng))
    } else {
      const runner={
        getObservation:()=>msg.obs,
        actionsRemaining:()=>msg.left,
        act(action) {
          if (!msg.left) return {ok:false}
          send({action})
          msg=read()
          return {ok:msg.ok}
        }
      }
      bot.planRound(runner,rng)
      if (msg.left && msg.obs.self.activeTraits.clockwork_forge>=2) {
        const pick=bot.chooseMechanicalConstruct?.(msg.obs,rng)
        if (pick) runner.act({...pick,type:'SET_CONSTRUCT'})
      }
      if (msg.left && msg.obs.self.merchantCargo>=4) {
        const tier=bot.chooseTradeReward?.(msg.obs,rng)
        if (tier!=null) runner.act({type:'REDEEM_MERCHANT',tier})
      }
      send({done:true})
    }
  }
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const mod=await import(pathToFileURL(process.argv[2]).href)
  await serve(mod[process.argv[3] || 'default'])
}
